-- ===========================================================================
-- FMS lot 1, étape 1.2 : mandats (docs/plans/fms-lot-1.md § 4 et 5).
-- DDL générée par Prisma, complétée à la main (numérotation, garde-fous,
-- RLS, audit) : sections marquées « écrit à la main ».
-- ===========================================================================

-- Numéro de mandat (L1-1, écrit à la main) : M-000123, par séquence, comme le
-- numéro groupe ; avant la table, dont c'est la valeur par défaut.
CREATE SEQUENCE IF NOT EXISTS mandat_numero_seq START WITH 1 INCREMENT BY 1;
CREATE OR REPLACE FUNCTION app_prochain_numero_mandat() RETURNS text
  LANGUAGE sql VOLATILE AS $$
    SELECT 'M-' || lpad(nextval('mandat_numero_seq')::text, 6, '0')
  $$;
GRANT USAGE, SELECT ON SEQUENCE mandat_numero_seq TO groupez_app;

-- CreateEnum
CREATE TYPE "StatutMandat" AS ENUM ('en_preparation', 'actif', 'suspendu', 'en_resiliation', 'termine');

-- CreateEnum
CREATE TYPE "ModeFacturation" AS ENUM ('forfait', 'temps_passe', 'mixte');

-- CreateEnum
CREATE TYPE "Periodicite" AS ENUM ('mensuelle', 'trimestrielle', 'semestrielle', 'annuelle');

-- CreateEnum
CREATE TYPE "MethodeTva" AS ENUM ('effective', 'tdfn', 'taux_forfaitaire');

-- CreateEnum
CREATE TYPE "ContrePrestationsTva" AS ENUM ('convenues', 'recues');

-- CreateEnum
CREATE TYPE "AssurancesMandat" AS ENUM ('chez_nous', 'externe', 'inconnu');

-- CreateEnum
CREATE TYPE "RealisePar" AS ENUM ('nous', 'client', 'tiers', 'non_concerne');

-- CreateEnum
CREATE TYPE "RoleMembreMandat" AS ENUM ('responsable', 'gestionnaire', 'collaborateur', 'controleur');

-- CreateTable
CREATE TABLE "mandat" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL DEFAULT app_prochain_numero_mandat(),
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "statut" "StatutMandat" NOT NULL DEFAULT 'en_preparation',
    "motif_statut" TEXT,
    "statut_change_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "debut" DATE,
    "fin" DATE,
    "mode_facturation" "ModeFacturation",
    "exercice_mois_debut" INTEGER NOT NULL DEFAULT 1,
    "frequence_comptable" "Periodicite",
    "tva_assujetti" BOOLEAN,
    "tva_methode" "MethodeTva",
    "tva_contre_prestations" "ContrePrestationsTva",
    "tva_periodicite" "Periodicite",
    "logiciel_client" TEXT,
    "logiciel_tenue" TEXT,
    "logiciels_remarque" TEXT,
    "assurances" "AssurancesMandat" NOT NULL DEFAULT 'inconnu',
    "remarques" TEXT,
    "cree_par_id" TEXT,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mandat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mandat_prestation" (
    "id" TEXT NOT NULL,
    "mandat_id" TEXT NOT NULL,
    "prestation_id" TEXT NOT NULL,
    "realise_par" "RealisePar" NOT NULL DEFAULT 'nous',
    "frequence" "Periodicite",
    "remarque" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mandat_prestation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mandat_membre" (
    "id" TEXT NOT NULL,
    "mandat_id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "role" "RoleMembreMandat" NOT NULL,
    "depuis" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mandat_membre_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mandat_numero_key" ON "mandat"("numero");

-- CreateIndex
CREATE INDEX "mandat_client_id_idx" ON "mandat"("client_id");

-- CreateIndex
CREATE INDEX "mandat_entite_id_statut_idx" ON "mandat"("entite_id", "statut");

-- CreateIndex
CREATE INDEX "mandat_prestation_prestation_id_idx" ON "mandat_prestation"("prestation_id");

-- CreateIndex
CREATE UNIQUE INDEX "mandat_prestation_mandat_id_prestation_id_key" ON "mandat_prestation"("mandat_id", "prestation_id");

-- CreateIndex
CREATE INDEX "mandat_membre_utilisateur_id_idx" ON "mandat_membre"("utilisateur_id");

-- CreateIndex
CREATE UNIQUE INDEX "mandat_membre_mandat_id_utilisateur_id_key" ON "mandat_membre"("mandat_id", "utilisateur_id");

-- AddForeignKey
ALTER TABLE "mandat" ADD CONSTRAINT "mandat_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat" ADD CONSTRAINT "mandat_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat" ADD CONSTRAINT "mandat_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat" ADD CONSTRAINT "mandat_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat_prestation" ADD CONSTRAINT "mandat_prestation_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat_prestation" ADD CONSTRAINT "mandat_prestation_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat_membre" ADD CONSTRAINT "mandat_membre_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandat_membre" ADD CONSTRAINT "mandat_membre_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Écrit à la main.
-- ===========================================================================

-- 1. Garde-fous -----------------------------------------------------------------

-- Au plus un mandat non terminé par client et par entité (D3).
CREATE UNIQUE INDEX mandat_un_en_cours ON "mandat" ("client_id", "entite_id")
  WHERE "statut" <> 'termine';
-- Un seul responsable par mandat.
CREATE UNIQUE INDEX mandat_membre_un_responsable ON "mandat_membre" ("mandat_id")
  WHERE "role" = 'responsable';

ALTER TABLE "mandat" ADD CONSTRAINT mandat_numero_format CHECK (numero ~ '^M-[0-9]{6,}$');
ALTER TABLE "mandat" ADD CONSTRAINT mandat_exercice CHECK (exercice_mois_debut BETWEEN 1 AND 12);
ALTER TABLE "mandat" ADD CONSTRAINT mandat_dates CHECK (fin IS NULL OR debut IS NULL OR fin >= debut);
-- Un mandat en cours a commencé ; un mandat terminé a une fin.
ALTER TABLE "mandat" ADD CONSTRAINT mandat_debut_en_cours
  CHECK (statut IN ('en_preparation', 'termine') OR debut IS NOT NULL);
ALTER TABLE "mandat" ADD CONSTRAINT mandat_fin_terminee CHECK (statut <> 'termine' OR fin IS NOT NULL);
-- Suspendre, résilier, terminer : avec un motif.
ALTER TABLE "mandat" ADD CONSTRAINT mandat_motif_statut CHECK (
  statut IN ('en_preparation', 'actif') OR length(btrim(coalesce(motif_statut, ''))) >= 3
);
-- La TVA ne se décrit que pour un assujetti.
ALTER TABLE "mandat" ADD CONSTRAINT mandat_tva_coherente CHECK (
  tva_assujetti IS TRUE
  OR (tva_methode IS NULL AND tva_contre_prestations IS NULL AND tva_periodicite IS NULL)
);

-- 2. Fonctions d'accès ------------------------------------------------------------

-- SECURITY DEFINER : lisent mandat et mandat_membre sans repasser par leurs
-- politiques (qui les appellent).
CREATE FUNCTION app_membre_du_mandat(p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM mandat_membre m
      WHERE m.mandat_id = p_mandat_id AND m.utilisateur_id = app_utilisateur_id()
    )
  $$;

CREATE FUNCTION app_responsable_du_mandat(p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM mandat_membre m
      WHERE m.mandat_id = p_mandat_id AND m.utilisateur_id = app_utilisateur_id()
        AND m.role = 'responsable'
    )
  $$;

-- L'utilisateur est-il membre d'un mandat non terminé de ce client (dans
-- l'entité donnée, ou dans une quelconque) ? Sert au périmètre
-- « mandats_attribues » des autres modules (tâches, lot 2).
CREATE FUNCTION app_membre_mandat_client(p_client_id text, p_entite_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM mandat d JOIN mandat_membre m ON m.mandat_id = d.id
      WHERE d.client_id = p_client_id AND d.statut <> 'termine'
        AND (p_entite_id IS NULL OR d.entite_id = p_entite_id)
        AND m.utilisateur_id = app_utilisateur_id()
    )
  $$;

-- Un mandat entre-t-il dans le périmètre « mandats » de l'utilisateur ?
-- « equipe » : un membre du mandat est moi ou dans une de mes équipes.
-- Le créateur voit le mandat qu'il prépare (avant d'y avoir mis l'équipe).
-- Reçoit les colonnes de la ligne, pas son id : une fonction STABLE ne voit
-- pas la ligne que la requête en cours insère (RETURNING de la création).
CREATE FUNCTION app_mandat_dans_perimetre(
  p_mandat_id text, p_entite_id text, p_statut text, p_cree_par_id text
) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne()
      OR CASE app_perimetre('mandats')
        WHEN 'tout' THEN true
        WHEN 'entite' THEN app_entite_autorisee(p_entite_id)
        WHEN 'equipe' THEN EXISTS (
          SELECT 1 FROM mandat_membre m WHERE m.mandat_id = p_mandat_id
            AND (m.utilisateur_id = app_utilisateur_id() OR app_dans_mes_equipes(m.utilisateur_id)))
        WHEN 'mandats_attribues' THEN app_membre_du_mandat(p_mandat_id)
        ELSE false
      END
      OR (p_statut = 'en_preparation' AND p_cree_par_id = app_utilisateur_id())
  $$;

-- Modifier un mandat (L1-4) : l'équipe du mandat, ou le périmètre « tout »
-- (direction) ; le créateur tant qu'il est en préparation. Jamais un mandat
-- terminé (sauf nLPD).
CREATE FUNCTION app_peut_modifier_mandat(p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne() OR app_a_permission('nlpd.effacer') OR EXISTS (
      SELECT 1 FROM mandat d
      WHERE d.id = p_mandat_id AND d.statut <> 'termine'
        AND app_a_permission('mandat.modifier') AND app_entite_autorisee(d.entite_id)
        AND (app_perimetre('mandats') = 'tout' OR app_membre_du_mandat(d.id)
             OR (d.statut = 'en_preparation' AND d.cree_par_id = app_utilisateur_id()))
    )
  $$;

-- Changer l'équipe (L1-4) : `mandat.attribuer` dans le périmètre, ou le
-- responsable du mandat ; le créateur tant qu'il est en préparation.
CREATE FUNCTION app_peut_attribuer_mandat(p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne() OR app_a_permission('nlpd.effacer') OR EXISTS (
      SELECT 1 FROM mandat d
      WHERE d.id = p_mandat_id AND d.statut <> 'termine' AND app_entite_autorisee(d.entite_id)
        AND (
          (app_a_permission('mandat.attribuer') AND app_mandat_dans_perimetre(d.id, d.entite_id, d.statut::text, d.cree_par_id))
          OR (app_a_permission('mandat.modifier') AND (
                app_responsable_du_mandat(d.id)
                OR (d.statut = 'en_preparation' AND d.cree_par_id = app_utilisateur_id())))
        )
    )
  $$;

-- Périmètre générique : cas « mandats_attribues » (membre d'un mandat du client).
CREATE OR REPLACE FUNCTION app_dans_perimetre(
  p_module text, p_entite_id text, p_client_id text, p_proprietaire_id text
) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_est_interne() OR CASE app_perimetre(p_module)
      WHEN 'tout' THEN true
      WHEN 'entite' THEN p_entite_id IS NULL OR app_entite_autorisee(p_entite_id)
      WHEN 'equipe' THEN p_proprietaire_id IS NOT NULL
        AND (p_proprietaire_id = app_utilisateur_id() OR app_dans_mes_equipes(p_proprietaire_id))
      WHEN 'clients_attribues' THEN p_client_id IS NOT NULL AND app_affecte_au_client(p_client_id)
      WHEN 'mandats_attribues' THEN p_client_id IS NOT NULL AND app_membre_mandat_client(p_client_id, p_entite_id)
      WHEN 'propre' THEN p_proprietaire_id IS NOT NULL AND p_proprietaire_id = app_utilisateur_id()
      ELSE false
    END
  $$;

-- 3. Triggers ---------------------------------------------------------------------

-- Cycle de vie (L1-2) : création en préparation ; transitions admises ;
-- terminer exige `mandat.cloturer` ou d'être le responsable ; un mandat
-- terminé ne change plus ; activer exige un responsable.
CREATE FUNCTION app_mandat_cycle_de_vie() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_libre boolean := app_est_interne() OR app_a_permission('nlpd.effacer');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.statut <> 'en_preparation' THEN
      RAISE EXCEPTION 'Un mandat se crée en préparation.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.statut_change_le := now();
    RETURN NEW;
  END IF;

  IF OLD.statut = 'termine' AND NOT v_libre THEN
    RAISE EXCEPTION 'Un mandat terminé ne se modifie plus.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.client_id <> OLD.client_id OR NEW.entite_id <> OLD.entite_id OR NEW.numero <> OLD.numero THEN
    RAISE EXCEPTION 'Le client, l''entité et le numéro d''un mandat ne changent pas.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.statut <> OLD.statut THEN
    IF NOT (
      (OLD.statut = 'en_preparation' AND NEW.statut IN ('actif', 'termine'))
      OR (OLD.statut = 'actif' AND NEW.statut IN ('suspendu', 'en_resiliation', 'termine'))
      OR (OLD.statut = 'suspendu' AND NEW.statut IN ('actif', 'en_resiliation', 'termine'))
      OR (OLD.statut = 'en_resiliation' AND NEW.statut IN ('actif', 'termine'))
    ) THEN
      RAISE EXCEPTION 'Passage de « % » à « % » non admis.', OLD.statut, NEW.statut
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.statut = 'termine' AND NOT (v_libre OR app_a_permission('mandat.cloturer')
                                        OR app_responsable_du_mandat(NEW.id)) THEN
      RAISE EXCEPTION 'Seuls le responsable du mandat et la direction le terminent.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.statut IN ('actif', 'suspendu', 'en_resiliation') AND NOT EXISTS (
      SELECT 1 FROM mandat_membre m WHERE m.mandat_id = NEW.id AND m.role = 'responsable'
    ) THEN
      RAISE EXCEPTION 'Un mandat en cours a un responsable.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.statut_change_le := now();
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER mandat_cycle_de_vie BEFORE INSERT OR UPDATE ON "mandat"
  FOR EACH ROW EXECUTE FUNCTION app_mandat_cycle_de_vie();

-- La relation client ↔ entité suit le mandat : en cours → « actif »,
-- terminé → « terminé », en préparation → « souhaité » si elle n'existe pas.
CREATE FUNCTION app_mandat_relation_entite() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.statut = OLD.statut THEN
    RETURN NULL;
  END IF;
  IF NEW.statut IN ('actif', 'suspendu', 'en_resiliation') THEN
    INSERT INTO client_entite (id, client_id, entite_id, statut, services, depuis, updated_at)
    VALUES (gen_random_uuid()::text, NEW.client_id, NEW.entite_id, 'actif', '{}', NEW.debut, now())
    ON CONFLICT (client_id, entite_id) DO UPDATE
      SET statut = 'actif', depuis = coalesce(client_entite.depuis, EXCLUDED.depuis),
          jusqua = NULL, updated_at = now();
  ELSIF NEW.statut = 'termine' THEN
    UPDATE client_entite SET statut = 'termine', jusqua = coalesce(NEW.fin, current_date), updated_at = now()
    WHERE client_id = NEW.client_id AND entite_id = NEW.entite_id AND statut <> 'termine';
  ELSE
    INSERT INTO client_entite (id, client_id, entite_id, statut, services, updated_at)
    VALUES (gen_random_uuid()::text, NEW.client_id, NEW.entite_id, 'souhaite', '{}', now())
    ON CONFLICT (client_id, entite_id) DO NOTHING;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER mandat_relation_entite AFTER INSERT OR UPDATE OF statut ON "mandat"
  FOR EACH ROW EXECUTE FUNCTION app_mandat_relation_entite();

-- Une prestation du mandat est une prestation de son entité.
CREATE FUNCTION app_mandat_prestation_entite() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM mandat d JOIN prestation p ON p.entite_id = d.entite_id
    WHERE d.id = NEW.mandat_id AND p.id = NEW.prestation_id
  ) THEN
    RAISE EXCEPTION 'La prestation n''appartient pas à l''entité du mandat.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER mandat_prestation_entite BEFORE INSERT OR UPDATE ON "mandat_prestation"
  FOR EACH ROW EXECUTE FUNCTION app_mandat_prestation_entite();

-- Un mandat en cours garde son responsable : on le remplace (changement de
-- personne sur la ligne), on ne le retire pas. Le membre a accès à l'entité.
CREATE FUNCTION app_mandat_membre_garde() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entite text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.role = 'responsable'
     AND (TG_OP = 'DELETE' OR NEW.role <> 'responsable' OR NEW.mandat_id <> OLD.mandat_id)
     AND NOT (app_est_interne() OR app_a_permission('nlpd.effacer'))
     AND EXISTS (SELECT 1 FROM mandat d WHERE d.id = OLD.mandat_id
                 AND d.statut IN ('actif', 'suspendu', 'en_resiliation')) THEN
    RAISE EXCEPTION 'Un mandat en cours garde un responsable : désignez-en un autre à sa place.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT d.entite_id INTO v_entite FROM mandat d WHERE d.id = NEW.mandat_id;
    IF NOT EXISTS (
      SELECT 1 FROM utilisateur u WHERE u.id = NEW.utilisateur_id AND u.actif
        AND (EXISTS (SELECT 1 FROM utilisateur_role ur JOIN role_entite re ON re.role_id = ur.role_id
                     JOIN role r ON r.id = ur.role_id AND r.actif
                     WHERE ur.utilisateur_id = u.id AND re.entite_id = v_entite)
             OR EXISTS (SELECT 1 FROM utilisateur_entite ue
                        WHERE ue.utilisateur_id = u.id AND ue.entite_id = v_entite))
    ) THEN
      RAISE EXCEPTION 'Un membre du mandat est un collaborateur actif de l''entité.'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END
$$;
CREATE TRIGGER mandat_membre_garde BEFORE INSERT OR UPDATE OR DELETE ON "mandat_membre"
  FOR EACH ROW EXECUTE FUNCTION app_mandat_membre_garde();

-- 4. Politiques -------------------------------------------------------------------

-- Lecture : données de l'entité, permission, périmètre du module et du client.
ALTER TABLE "mandat" ENABLE ROW LEVEL SECURITY;
CREATE POLICY mandat_lecture ON "mandat" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR (app_peut_lire_client() AND app_a_permission('mandat.consulter')
        AND app_entite_autorisee(entite_id)
        AND app_mandat_dans_perimetre(id, entite_id, statut::text, cree_par_id)
        AND app_client_dans_perimetre(client_id))
  )
);
CREATE POLICY mandat_creation ON "mandat" FOR INSERT WITH CHECK (
  app_est_interne() OR (
    app_a_permission('mandat.creer') AND app_entite_autorisee(entite_id)
    AND app_client_dans_perimetre(client_id) AND cree_par_id = app_utilisateur_id()
  )
);
CREATE POLICY mandat_modification ON "mandat" FOR UPDATE
  USING (app_peut_modifier_mandat(id))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer') OR app_entite_autorisee(entite_id));
CREATE POLICY mandat_suppression ON "mandat" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));

-- Prestations et équipe : visibles avec leur mandat (sous-requête soumise à la
-- politique de lecture du mandat) ; écrites selon L1-4.
ALTER TABLE "mandat_prestation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY mandat_prestation_lecture ON "mandat_prestation" FOR SELECT
  USING (EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id));
CREATE POLICY mandat_prestation_ecriture ON "mandat_prestation" FOR ALL
  USING (app_peut_modifier_mandat(mandat_id))
  WITH CHECK (app_peut_modifier_mandat(mandat_id));

ALTER TABLE "mandat_membre" ENABLE ROW LEVEL SECURITY;
CREATE POLICY mandat_membre_lecture ON "mandat_membre" FOR SELECT
  USING (EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id));
CREATE POLICY mandat_membre_ecriture ON "mandat_membre" FOR ALL
  USING (app_peut_attribuer_mandat(mandat_id))
  WITH CHECK (app_peut_attribuer_mandat(mandat_id));

-- Module désactivé : lecture fermée (comme les autres modules, migration
-- 20261215180000_modules_lecture).
CREATE POLICY mandat_module_actif ON "mandat" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('mandats'));
CREATE POLICY mandat_prestation_module_actif ON "mandat_prestation" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('mandats'));
CREATE POLICY mandat_membre_module_actif ON "mandat_membre" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('mandats'));

-- 5. Journal d'audit automatique -------------------------------------------------

CREATE TRIGGER audit_mandat            AFTER INSERT OR UPDATE OR DELETE ON "mandat"            FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_mandat_prestation AFTER INSERT OR UPDATE OR DELETE ON "mandat_prestation" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_mandat_membre     AFTER INSERT OR UPDATE OR DELETE ON "mandat_membre"     FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 6. Journal : les lignes d'un mandat portent le client du mandat ------------------

CREATE OR REPLACE FUNCTION audit_modification() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_action        "ActionAudit";
  v_avant         jsonb;
  v_apres         jsonb;
  v_ressource_id  text;
  v_client_id     text;
  v_entite_id     text;
  v_acteur_type   text := nullif(app_acteur_type(), '');
  v_utilisateur   text := nullif(app_utilisateur_id(), '');
  v_libelle       text := nullif(current_setting('app.acteur_libelle', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'creation';
    v_apres  := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'modification';
    v_avant  := to_jsonb(OLD);
    v_apres  := to_jsonb(NEW);
    IF v_avant = v_apres THEN
      RETURN NULL; -- rien n'a changé, rien à journaliser
    END IF;
  ELSE
    v_action := 'suppression';
    v_avant  := to_jsonb(OLD);
  END IF;

  -- Colonnes sensibles nommées en argument du trigger (coût horaire, type
  -- d'absence…) : le journal garde qui a changé quoi et quand, pas la valeur.
  IF TG_NARGS > 0 THEN
    FOR i IN 0 .. TG_NARGS - 1 LOOP
      IF v_avant ? TG_ARGV[i] THEN
        v_avant := jsonb_set(v_avant, ARRAY[TG_ARGV[i]], to_jsonb('(masqué)'::text));
      END IF;
      IF v_apres ? TG_ARGV[i] THEN
        v_apres := jsonb_set(v_apres, ARRAY[TG_ARGV[i]], to_jsonb('(masqué)'::text));
      END IF;
    END LOOP;
  END IF;

  -- Identifiant de la ligne : colonne id, sinon code (module, permission),
  -- sinon clé composite (role_entite).
  v_ressource_id := coalesce(
    v_apres ->> 'id', v_avant ->> 'id',
    v_apres ->> 'code', v_avant ->> 'code', -- module, permission (clé « code »)
    concat_ws(':', coalesce(v_apres ->> 'role_id', v_avant ->> 'role_id'),
                   coalesce(v_apres ->> 'entite_id', v_avant ->> 'entite_id'))
  );

  -- Client et entité concernés, si la ligne existe encore (clés étrangères).
  v_client_id := coalesce(v_apres ->> 'client_id', v_avant ->> 'client_id',
                          v_apres ->> 'client_source_id', v_avant ->> 'client_source_id',
                          CASE WHEN TG_TABLE_NAME = 'client' THEN v_ressource_id END);
  v_client_id := (SELECT c.id FROM client c WHERE c.id = v_client_id);
  v_entite_id := coalesce(v_apres ->> 'entite_id', v_avant ->> 'entite_id',
                          CASE WHEN TG_TABLE_NAME = 'entite' THEN v_ressource_id END);
  -- Lignes d'un mandat (prestations, équipe) : client et entité du mandat,
  -- pour qu'elles entrent dans le journal du client (export nLPD).
  IF v_client_id IS NULL AND coalesce(v_apres ->> 'mandat_id', v_avant ->> 'mandat_id') IS NOT NULL THEN
    SELECT d.client_id, coalesce(v_entite_id, d.entite_id) INTO v_client_id, v_entite_id
    FROM mandat d WHERE d.id = coalesce(v_apres ->> 'mandat_id', v_avant ->> 'mandat_id');
  END IF;
  v_entite_id := (SELECT e.id FROM entite e WHERE e.id = v_entite_id);

  -- Si l'utilisateur du contexte n'existe pas (ou plus), on garde son id en libellé.
  IF v_utilisateur IS NOT NULL AND NOT EXISTS (SELECT 1 FROM utilisateur u WHERE u.id = v_utilisateur) THEN
    v_libelle := coalesce(v_libelle, 'utilisateur:' || v_utilisateur);
    v_utilisateur := NULL;
  END IF;

  INSERT INTO journal_audit (
    id, horodatage, acteur_type, utilisateur_id, acteur_libelle, action,
    ressource, ressource_id, client_id, entite_id, avant, apres,
    ip, user_agent, requete_id
  ) VALUES (
    gen_random_uuid()::text,
    now(),
    coalesce(v_acteur_type, 'systeme')::"ActeurType",
    v_utilisateur,
    v_libelle,
    v_action,
    TG_TABLE_NAME,
    v_ressource_id,
    v_client_id,
    v_entite_id,
    v_avant,
    v_apres,
    nullif(current_setting('app.ip', true), ''),
    nullif(current_setting('app.user_agent', true), ''),
    nullif(current_setting('app.requete_id', true), '')
  );
  RETURN NULL;
END
$$;
