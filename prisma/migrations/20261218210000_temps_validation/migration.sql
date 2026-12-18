-- CreateTable
CREATE TABLE "periode_temps" (
    "mois" TEXT NOT NULL,
    "verrouille_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verrouille_par_id" TEXT,

    CONSTRAINT "periode_temps_pkey" PRIMARY KEY ("mois")
);

-- AddForeignKey
ALTER TABLE "periode_temps" ADD CONSTRAINT "periode_temps_verrouille_par_id_fkey" FOREIGN KEY ("verrouille_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =============================================================================
-- FMS lot 2, étape 2.6 : validation des temps et verrouillage du mois
-- (docs/plans/fms-lot-2.md § 4 et § 6, écrans 7 à 9 ; L2-2, L2-3, L2-8).
-- =============================================================================

-- 1. Permissions ----------------------------------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('temps.valider', 'temps', 'valider', 'Valider ou refuser les heures de toute l''équipe (entités du périmètre)', false, true, false),
  ('temps.verrouiller', 'temps', 'administrer', 'Verrouiller et déverrouiller un mois de temps', false, true, false),
  ('temps.exporter', 'temps', 'exporter', 'Exporter les temps saisis (CSV, Excel)', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('direction', 'temps.valider'), ('direction', 'temps.verrouiller'), ('direction', 'temps.exporter')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Mois verrouillés -------------------------------------------------------------------

ALTER TABLE "periode_temps" ADD CONSTRAINT periode_temps_mois
  CHECK (mois ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

CREATE FUNCTION app_temps_mois_verrouille(p_date date) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM periode_temps WHERE mois = to_char(p_date, 'YYYY-MM'))
  $$;

-- Un mois se verrouille une fois sa saisie fermée (dès le 6 du mois suivant,
-- L2-3), et quand plus aucune heure n'y attend de validation.
CREATE FUNCTION app_periode_temps_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_debut date;
BEGIN
  IF app_est_interne() THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Un verrouillage ne se modifie pas.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  v_debut := to_date(NEW.mois || '-01', 'YYYY-MM-DD');
  IF (now() AT TIME ZONE 'Europe/Zurich')::date
     <= (v_debut + interval '1 month' + interval '4 days')::date THEN
    RAISE EXCEPTION 'Ce mois est encore ouvert à la saisie (jusqu''au 5 du mois suivant).'
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM saisie_temps
             WHERE date >= v_debut AND date < v_debut + interval '1 month' AND statut = 'soumis') THEN
    RAISE EXCEPTION 'Des heures de ce mois attendent encore leur validation.'
      USING ERRCODE = 'check_violation';
  END IF;
  NEW.verrouille_par_id := nullif(app_utilisateur_id(), '');
  NEW.verrouille_le := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER periode_temps_controle
  BEFORE INSERT OR UPDATE OR DELETE ON "periode_temps"
  FOR EACH ROW EXECUTE FUNCTION app_periode_temps_controle();

ALTER TABLE "periode_temps" ENABLE ROW LEVEL SECURITY;
CREATE POLICY periode_temps_lecture ON "periode_temps" FOR SELECT USING (app_contexte_present());
CREATE POLICY periode_temps_ecriture ON "periode_temps" FOR ALL
  USING (app_est_interne() OR app_a_permission('temps.verrouiller'))
  WITH CHECK (app_est_interne() OR app_a_permission('temps.verrouiller'));
CREATE TRIGGER audit_periode_temps AFTER INSERT OR UPDATE OR DELETE ON "periode_temps" FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 3. Validation -----------------------------------------------------------------------

-- Qui valide les heures d'une personne : jamais elle-même (quatre yeux) ; la
-- direction (temps.valider) dans ses entités ; le responsable du mandat pour
-- les heures du mandat (L2-2).
CREATE FUNCTION app_temps_validable(p_auteur text, p_entite_id text, p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT p_auteur <> app_utilisateur_id() AND (
      (app_a_permission('temps.valider') AND app_entite_autorisee(p_entite_id))
      OR (p_mandat_id IS NOT NULL AND app_responsable_du_mandat(p_mandat_id))
    )
  $$;

CREATE OR REPLACE FUNCTION app_saisie_temps_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tache record;
  v_mandat record;
  v_contenu_change boolean;
  v_auteur boolean;
BEGIN
  -- Effacement nLPD et contextes internes : pas de contrôle métier.
  IF app_est_interne() OR app_est_nlpd() THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  -- Mois verrouillé (étape 2.6) : plus rien ne bouge sur ses jours.
  IF (TG_OP <> 'INSERT' AND app_temps_mois_verrouille(OLD.date))
     OR (TG_OP <> 'DELETE' AND app_temps_mois_verrouille(NEW.date)) THEN
    RAISE EXCEPTION 'Ce mois est verrouillé.' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.statut NOT IN ('brouillon', 'refuse') THEN
      RAISE EXCEPTION 'Une saisie soumise ou validée ne se supprime pas.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT app_temps_jour_ouvert(OLD.date) THEN
      RAISE EXCEPTION 'Ce jour n''est plus ouvert à la saisie.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  -- Effacement d'une tâche, d'un mandat ou d'un client (clé mise à NULL) : admis.
  IF TG_OP = 'UPDATE'
     AND (NEW.tache_id IS NULL OR NEW.tache_id = OLD.tache_id)
     AND (NEW.mandat_id IS NULL OR NEW.mandat_id = OLD.mandat_id)
     AND (NEW.client_id IS NULL OR NEW.client_id = OLD.client_id)
     AND (NEW.tache_id IS DISTINCT FROM OLD.tache_id OR NEW.mandat_id IS DISTINCT FROM OLD.mandat_id
          OR NEW.client_id IS DISTINCT FROM OLD.client_id)
     AND (NEW.date, NEW.minutes, NEW.statut, NEW.facturable, NEW.activite_id, NEW.prestation_id)
         IS NOT DISTINCT FROM (OLD.date, OLD.minutes, OLD.statut, OLD.facturable, OLD.activite_id, OLD.prestation_id) THEN
    RETURN NEW;
  END IF;

  -- Objet de la saisie : la tâche donne client, mandat et entité ; le mandat
  -- donne client et entité.
  IF NEW.tache_id IS NOT NULL THEN
    SELECT client_id, mandat_id, entite_id INTO v_tache FROM tache WHERE id = NEW.tache_id;
    IF v_tache.client_id IS NULL THEN
      RAISE EXCEPTION 'Le temps se saisit sur une tâche d''un client.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.client_id := v_tache.client_id;
    NEW.mandat_id := coalesce(v_tache.mandat_id, NEW.mandat_id);
    NEW.entite_id := coalesce(v_tache.entite_id, NEW.entite_id);
  END IF;
  IF NEW.mandat_id IS NOT NULL THEN
    SELECT client_id, entite_id INTO v_mandat FROM mandat WHERE id = NEW.mandat_id;
    IF NEW.client_id IS NOT NULL AND NEW.client_id <> v_mandat.client_id THEN
      RAISE EXCEPTION 'Le mandat n''est pas celui de ce client.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.client_id := v_mandat.client_id;
    NEW.entite_id := v_mandat.entite_id;
  END IF;
  IF NEW.activite_id IS NOT NULL THEN
    NEW.facturable := false;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.statut <> 'brouillon' THEN
      RAISE EXCEPTION 'Une saisie se crée en brouillon.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT app_temps_jour_ouvert(NEW.date) THEN
      RAISE EXCEPTION 'Ce jour n''est pas ouvert à la saisie (au plus la semaine en cours ; le mois précédent jusqu''au 5).'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.soumis_le := NULL;
    NEW.valide_par_id := NULL;
    NEW.valide_le := NULL;
    NEW.motif_refus := NULL;
    RETURN NEW;
  END IF;

  -- UPDATE : auteur et jour d'origine figés.
  IF NEW.utilisateur_id <> OLD.utilisateur_id THEN
    RAISE EXCEPTION 'Une saisie reste à son auteur.' USING ERRCODE = 'check_violation';
  END IF;
  v_contenu_change := (NEW.date, NEW.minutes, NEW.client_id, NEW.mandat_id, NEW.tache_id,
                       NEW.prestation_id, NEW.activite_id, NEW.facturable, NEW.commentaire, NEW.entite_id)
    IS DISTINCT FROM (OLD.date, OLD.minutes, OLD.client_id, OLD.mandat_id, OLD.tache_id,
                      OLD.prestation_id, OLD.activite_id, OLD.facturable, OLD.commentaire, OLD.entite_id);
  IF v_contenu_change THEN
    IF OLD.statut NOT IN ('brouillon', 'refuse') THEN
      RAISE EXCEPTION 'Une saisie soumise ou validée ne se modifie plus.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT app_temps_jour_ouvert(OLD.date) OR NOT app_temps_jour_ouvert(NEW.date) THEN
      RAISE EXCEPTION 'Ce jour n''est plus ouvert à la saisie.' USING ERRCODE = 'check_violation';
    END IF;
    -- Une saisie refusée corrigée redevient un brouillon.
    IF NEW.statut = OLD.statut AND OLD.statut = 'refuse' THEN
      NEW.statut := 'brouillon';
    END IF;
  END IF;

  v_auteur := OLD.utilisateur_id = app_utilisateur_id();
  IF NOT v_auteur THEN
    -- Validateur (étape 2.6) : le statut seulement, jamais le contenu.
    IF v_contenu_change OR NOT app_temps_validable(OLD.utilisateur_id, OLD.entite_id, OLD.mandat_id) THEN
      RAISE EXCEPTION 'Seul l''auteur modifie sa saisie.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT ((OLD.statut = 'soumis' AND NEW.statut IN ('valide', 'refuse'))
            OR (OLD.statut = 'valide' AND NEW.statut = 'soumis')) THEN
      RAISE EXCEPTION 'Changement de statut impossible.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.soumis_le := OLD.soumis_le;
    IF NEW.statut = 'valide' THEN
      NEW.valide_par_id := app_utilisateur_id();
      NEW.valide_le := now();
      NEW.motif_refus := NULL;
    ELSIF NEW.statut = 'refuse' THEN
      NEW.valide_par_id := app_utilisateur_id();
      NEW.valide_le := now();
    ELSE
      NEW.valide_par_id := NULL;
      NEW.valide_le := NULL;
      NEW.motif_refus := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.statut IS DISTINCT FROM OLD.statut THEN
    -- L'auteur soumet, retire sa soumission ou reprend un refus ; il ne
    -- valide ni ne refuse ses propres heures.
    IF NOT ((OLD.statut IN ('brouillon', 'refuse') AND NEW.statut IN ('soumis', 'brouillon'))
            OR (OLD.statut = 'soumis' AND NEW.statut = 'brouillon')) THEN
      RAISE EXCEPTION 'Changement de statut impossible.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.soumis_le := CASE WHEN NEW.statut = 'soumis' THEN now() ELSE NULL END;
    NEW.valide_par_id := NULL;
    NEW.valide_le := NULL;
    IF NEW.statut = 'soumis' THEN
      NEW.motif_refus := NULL;
    END IF;
  ELSIF v_contenu_change THEN
    NEW.valide_par_id := NULL;
    NEW.valide_le := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP POLICY saisie_temps_modification ON "saisie_temps";
CREATE POLICY saisie_temps_modification ON "saisie_temps" FOR UPDATE
  USING (
    app_est_interne() OR app_est_nlpd() OR utilisateur_id = app_utilisateur_id()
    OR app_temps_validable(utilisateur_id, entite_id, mandat_id)
  )
  WITH CHECK (
    app_est_interne() OR app_est_nlpd()
    OR (
      utilisateur_id = app_utilisateur_id()
      AND app_a_permission('temps.saisir')
      AND app_entite_autorisee(entite_id)
    )
    OR app_temps_validable(utilisateur_id, entite_id, mandat_id)
  );
