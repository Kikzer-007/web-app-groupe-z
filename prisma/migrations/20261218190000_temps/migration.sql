-- CreateEnum
CREATE TYPE "StatutTemps" AS ENUM ('brouillon', 'soumis', 'valide', 'refuse');

-- CreateTable
CREATE TABLE "activite_interne" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activite_interne_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saisie_temps" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "entite_id" TEXT NOT NULL,
    "client_id" TEXT,
    "mandat_id" TEXT,
    "tache_id" TEXT,
    "prestation_id" TEXT,
    "activite_id" TEXT,
    "client_efface" BOOLEAN NOT NULL DEFAULT false,
    "facturable" BOOLEAN NOT NULL DEFAULT false,
    "commentaire" TEXT,
    "statut" "StatutTemps" NOT NULL DEFAULT 'brouillon',
    "soumis_le" TIMESTAMP(3),
    "motif_refus" TEXT,
    "valide_par_id" TEXT,
    "valide_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saisie_temps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "activite_interne_code_key" ON "activite_interne"("code");

-- CreateIndex
CREATE INDEX "saisie_temps_utilisateur_id_date_idx" ON "saisie_temps"("utilisateur_id", "date");

-- CreateIndex
CREATE INDEX "saisie_temps_mandat_id_idx" ON "saisie_temps"("mandat_id");

-- CreateIndex
CREATE INDEX "saisie_temps_client_id_idx" ON "saisie_temps"("client_id");

-- CreateIndex
CREATE INDEX "saisie_temps_tache_id_idx" ON "saisie_temps"("tache_id");

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_tache_id_fkey" FOREIGN KEY ("tache_id") REFERENCES "tache"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_activite_id_fkey" FOREIGN KEY ("activite_id") REFERENCES "activite_interne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisie_temps" ADD CONSTRAINT "saisie_temps_valide_par_id_fkey" FOREIGN KEY ("valide_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =============================================================================
-- FMS lot 2, étape 2.5 : saisie du temps (docs/plans/fms-lot-2.md § 5.3).
-- Réponses du 18.12.2026 : fiduciaire d'abord (L2-2), saisie ouverte jusqu'au
-- 5 du mois suivant (L2-3), quatre activités internes (L2-4), chacun voit ses
-- heures, le responsable du mandat et la direction celles de l'équipe (L2-8,
-- la validation arrive à l'étape 2.6).
-- =============================================================================

-- 1. Module, permission, rôles de départ ------------------------------------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('temps', 'Temps', 'Saisie des heures, validation et verrouillage du mois', 25, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('temps.saisir', 'temps', 'creer', 'Saisir ses heures (Ma semaine, depuis une tâche)', false, true, false),
  ('temps.consulter', 'temps', 'consulter', 'Consulter les heures de toute l''équipe (entités du périmètre)', false, true, false)
ON CONFLICT ("code") DO NOTHING;

-- Fiduciaire d'abord (L2-2) : les autres rôles l'obtiendront par l'écran des rôles.
INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('fiduciaire', 'temps.saisir'), ('direction', 'temps.saisir'), ('direction', 'temps.consulter')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Activités internes de départ (L2-4), tenues ensuite dans Référentiels -----------

INSERT INTO "activite_interne" ("id", "code", "libelle", "ordre", "updated_at") VALUES
  (gen_random_uuid()::text, 'formation', 'Formation', 10, now()),
  (gen_random_uuid()::text, 'administration', 'Administration interne', 20, now()),
  (gen_random_uuid()::text, 'seance', 'Séances internes', 30, now()),
  (gen_random_uuid()::text, 'developpement_commercial', 'Développement commercial', 40, now())
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "activite_interne" ADD CONSTRAINT activite_interne_code CHECK (code ~ '^[a-z][a-z0-9_]{1,39}$');
ALTER TABLE "activite_interne" ADD CONSTRAINT activite_interne_libelle
  CHECK (length(btrim(libelle)) BETWEEN 2 AND 120);

-- 3. Contrôles des saisies ------------------------------------------------------------

ALTER TABLE "saisie_temps" ADD CONSTRAINT saisie_temps_minutes
  CHECK (minutes > 0 AND minutes <= 1440 AND minutes % 15 = 0);
-- Sur un client ou sur une activité interne, pas les deux ; un client effacé
-- (nLPD) laisse les heures sans l'un ni l'autre.
ALTER TABLE "saisie_temps" ADD CONSTRAINT saisie_temps_objet CHECK (
  NOT (client_id IS NOT NULL AND activite_id IS NOT NULL)
  AND (client_id IS NOT NULL OR activite_id IS NOT NULL OR client_efface)
);
ALTER TABLE "saisie_temps" ADD CONSTRAINT saisie_temps_activite_non_facturable
  CHECK (activite_id IS NULL OR NOT facturable);
ALTER TABLE "saisie_temps" ADD CONSTRAINT saisie_temps_commentaire
  CHECK (commentaire IS NULL OR length(commentaire) <= 1000);
ALTER TABLE "saisie_temps" ADD CONSTRAINT saisie_temps_motif
  CHECK (statut <> 'refuse' OR length(btrim(coalesce(motif_refus, ''))) > 0);

-- Une ligne par jour et par objet (client, mandat, tâche, prestation, activité,
-- facturable) : la grille de la semaine écrit une cellule, pas une liste.
CREATE UNIQUE INDEX saisie_temps_cellule ON "saisie_temps"
  (utilisateur_id, date, client_id, mandat_id, tache_id, prestation_id, activite_id, facturable)
  NULLS NOT DISTINCT WHERE NOT client_efface;

-- Jours ouverts à la saisie (heure de Zurich) : jusqu'à la fin de la semaine
-- en cours ; dans le mois en cours, et dans le mois précédent jusqu'au 5 (L2-3).
CREATE FUNCTION app_temps_jour_ouvert(p_date date) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    WITH j AS (SELECT (now() AT TIME ZONE 'Europe/Zurich')::date AS aujourdhui)
    SELECT p_date <= aujourdhui + (7 - extract(isodow FROM aujourdhui)::int)
       AND p_date >= CASE WHEN extract(day FROM aujourdhui) <= 5
                          THEN (date_trunc('month', aujourdhui) - interval '1 month')::date
                          ELSE date_trunc('month', aujourdhui)::date END
    FROM j
  $$;

CREATE FUNCTION app_saisie_temps_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tache record;
  v_mandat record;
  v_contenu_change boolean;
BEGIN
  -- Effacement nLPD et contextes internes : pas de contrôle métier.
  IF app_est_interne() OR app_est_nlpd() THEN
    RETURN coalesce(NEW, OLD);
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

  IF NEW.statut IS DISTINCT FROM OLD.statut THEN
    -- Étape 2.5 : l'auteur soumet, retire sa soumission ou reprend un refus.
    -- Valider et refuser arrivent avec l'étape 2.6.
    IF NOT ((OLD.statut IN ('brouillon', 'refuse') AND NEW.statut IN ('soumis', 'brouillon'))
            OR (OLD.statut = 'soumis' AND NEW.statut = 'brouillon')) THEN
      RAISE EXCEPTION 'Changement de statut impossible.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.soumis_le := CASE WHEN NEW.statut = 'soumis' THEN now() ELSE NULL END;
    IF NEW.statut = 'soumis' THEN
      NEW.motif_refus := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER saisie_temps_controle
  BEFORE INSERT OR UPDATE OR DELETE ON "saisie_temps"
  FOR EACH ROW EXECUTE FUNCTION app_saisie_temps_controle();

-- 24 heures au plus par personne et par jour (vérifié en fin d'instruction,
-- pour qu'une grille entière puisse s'enregistrer).
CREATE FUNCTION app_saisie_temps_total_jour() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT sum(minutes) FROM saisie_temps
      WHERE utilisateur_id = NEW.utilisateur_id AND date = NEW.date) > 1440 THEN
    RAISE EXCEPTION 'Plus de 24 heures saisies sur une journée.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER saisie_temps_total_jour
  AFTER INSERT OR UPDATE OF minutes, date ON "saisie_temps"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app_saisie_temps_total_jour();

-- 4. Visibilité ---------------------------------------------------------------------

ALTER TABLE "activite_interne" ENABLE ROW LEVEL SECURITY;
CREATE POLICY activite_interne_lecture ON "activite_interne" FOR SELECT USING (app_contexte_present());
CREATE POLICY activite_interne_ecriture ON "activite_interne" FOR ALL
  USING (app_est_interne() OR app_a_permission('referentiel.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('referentiel.gerer'));

-- Chacun ses heures ; le responsable d'un mandat voit celles du mandat, la
-- direction (temps.consulter) celles de ses entités (L2-8).
ALTER TABLE "saisie_temps" ENABLE ROW LEVEL SECURITY;
CREATE POLICY saisie_temps_lecture ON "saisie_temps" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd() OR utilisateur_id = app_utilisateur_id()
    OR (app_a_permission('temps.consulter') AND app_entite_autorisee(entite_id))
    OR (mandat_id IS NOT NULL AND app_responsable_du_mandat(mandat_id))
  )
);
CREATE POLICY saisie_temps_module_actif ON "saisie_temps" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('temps'));
CREATE POLICY saisie_temps_creation ON "saisie_temps" FOR INSERT WITH CHECK (
  app_est_interne() OR (
    utilisateur_id = app_utilisateur_id()
    AND app_a_permission('temps.saisir')
    AND app_entite_autorisee(entite_id)
    AND (client_id IS NULL OR app_client_lisible(client_id))
    AND (mandat_id IS NULL OR EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id))
    AND (tache_id IS NULL OR EXISTS (SELECT 1 FROM tache t WHERE t.id = tache_id))
  )
);
CREATE POLICY saisie_temps_modification ON "saisie_temps" FOR UPDATE
  USING (app_est_interne() OR app_est_nlpd() OR utilisateur_id = app_utilisateur_id())
  WITH CHECK (
    app_est_interne() OR app_est_nlpd() OR (
      utilisateur_id = app_utilisateur_id()
      AND app_a_permission('temps.saisir')
      AND app_entite_autorisee(entite_id)
    )
  );
CREATE POLICY saisie_temps_suppression ON "saisie_temps" FOR DELETE
  USING (app_est_interne() OR app_est_nlpd() OR utilisateur_id = app_utilisateur_id());

-- 5. Journal (le commentaire, qui peut nommer le client, est masqué) ------------------

CREATE TRIGGER audit_activite_interne AFTER INSERT OR UPDATE OR DELETE ON "activite_interne" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_saisie_temps AFTER INSERT OR UPDATE OR DELETE ON "saisie_temps" FOR EACH ROW EXECUTE FUNCTION audit_modification('commentaire');
