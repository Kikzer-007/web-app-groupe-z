-- CreateEnum
CREATE TYPE "RecurrenceProcessus" AS ENUM ('aucune', 'mensuelle', 'trimestrielle', 'semestrielle', 'annuelle');

-- CreateEnum
CREATE TYPE "StatutProcessus" AS ENUM ('en_cours', 'termine', 'annule');

-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "etape_id" TEXT,
ADD COLUMN     "processus_id" TEXT;

-- CreateTable
CREATE TABLE "modele_processus" (
    "id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT,
    "prestation_id" TEXT,
    "recurrence" "RecurrenceProcessus" NOT NULL DEFAULT 'aucune',
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modele_processus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modele_etape" (
    "id" TEXT NOT NULL,
    "modele_id" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "role" "RoleMembreMandat",
    "delai_jours" INTEGER NOT NULL DEFAULT 0,
    "duree_prevue_minutes" INTEGER,
    "prestation_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modele_etape_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modele_etape_dependance" (
    "id" TEXT NOT NULL,
    "etape_id" TEXT NOT NULL,
    "depend_de_id" TEXT NOT NULL,

    CONSTRAINT "modele_etape_dependance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processus" (
    "id" TEXT NOT NULL,
    "modele_id" TEXT NOT NULL,
    "mandat_id" TEXT NOT NULL,
    "periode" TEXT NOT NULL,
    "statut" "StatutProcessus" NOT NULL DEFAULT 'en_cours',
    "lance_par_id" TEXT,
    "lance_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "termine_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "processus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "modele_processus_entite_id_libelle_key" ON "modele_processus"("entite_id", "libelle");

-- CreateIndex
CREATE INDEX "modele_etape_modele_id_ordre_idx" ON "modele_etape"("modele_id", "ordre");

-- CreateIndex
CREATE INDEX "modele_etape_dependance_depend_de_id_idx" ON "modele_etape_dependance"("depend_de_id");

-- CreateIndex
CREATE UNIQUE INDEX "modele_etape_dependance_etape_id_depend_de_id_key" ON "modele_etape_dependance"("etape_id", "depend_de_id");

-- CreateIndex
CREATE INDEX "processus_mandat_id_idx" ON "processus"("mandat_id");

-- CreateIndex
CREATE UNIQUE INDEX "processus_modele_id_mandat_id_periode_key" ON "processus"("modele_id", "mandat_id", "periode");

-- CreateIndex
CREATE INDEX "tache_processus_id_idx" ON "tache"("processus_id");

-- CreateIndex
CREATE UNIQUE INDEX "tache_processus_id_etape_id_key" ON "tache"("processus_id", "etape_id");

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_processus_id_fkey" FOREIGN KEY ("processus_id") REFERENCES "processus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_etape_id_fkey" FOREIGN KEY ("etape_id") REFERENCES "modele_etape"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_processus" ADD CONSTRAINT "modele_processus_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_processus" ADD CONSTRAINT "modele_processus_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_etape" ADD CONSTRAINT "modele_etape_modele_id_fkey" FOREIGN KEY ("modele_id") REFERENCES "modele_processus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_etape" ADD CONSTRAINT "modele_etape_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_etape_dependance" ADD CONSTRAINT "modele_etape_dependance_etape_id_fkey" FOREIGN KEY ("etape_id") REFERENCES "modele_etape"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_etape_dependance" ADD CONSTRAINT "modele_etape_dependance_depend_de_id_fkey" FOREIGN KEY ("depend_de_id") REFERENCES "modele_etape"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processus" ADD CONSTRAINT "processus_modele_id_fkey" FOREIGN KEY ("modele_id") REFERENCES "modele_processus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processus" ADD CONSTRAINT "processus_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processus" ADD CONSTRAINT "processus_lance_par_id_fkey" FOREIGN KEY ("lance_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =============================================================================
-- FMS lot 2, étape 2.3 : modèles de processus et lancement sur un mandat
-- (docs/plans/fms-lot-2.md § 5.2). Modèles fictifs dans le seed en attendant
-- les vrais processus de la fiduciaire (L2-5).
-- =============================================================================

-- 1. Catalogue et rôles de départ ----------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('processus.gerer', 'historique_taches', 'administrer', 'Gérer les modèles de processus (étapes, rôles, délais)', false, true, false),
  ('processus.lancer', 'historique_taches', 'creer', 'Lancer un processus sur un mandat (membres du mandat)', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('fiduciaire', 'processus.lancer'),
  ('direction', 'processus.lancer'), ('direction', 'processus.gerer')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Contrôles ---------------------------------------------------------------------

ALTER TABLE "modele_processus" ADD CONSTRAINT modele_processus_libelle
  CHECK (length(btrim(libelle)) BETWEEN 1 AND 120);
ALTER TABLE "modele_etape" ADD CONSTRAINT modele_etape_titre
  CHECK (length(btrim(titre)) BETWEEN 1 AND 200);
ALTER TABLE "modele_etape" ADD CONSTRAINT modele_etape_ordre CHECK (ordre >= 1);
ALTER TABLE "modele_etape" ADD CONSTRAINT modele_etape_delai CHECK (delai_jours BETWEEN 0 AND 365);
ALTER TABLE "modele_etape" ADD CONSTRAINT modele_etape_duree
  CHECK (duree_prevue_minutes IS NULL OR (duree_prevue_minutes > 0 AND duree_prevue_minutes % 15 = 0));
ALTER TABLE "modele_etape_dependance" ADD CONSTRAINT modele_etape_dependance_pas_elle_meme
  CHECK (etape_id <> depend_de_id);
ALTER TABLE "processus" ADD CONSTRAINT processus_periode
  CHECK (periode ~ '^\d{4}(-(0[1-9]|1[0-2])|-T[1-4]|-S[12]|-(0[1-9]|1[0-2])-\d{2})?$');

-- Dépendance entre étapes du même modèle, sans boucle.
CREATE FUNCTION app_modele_etape_dependance_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT modele_id FROM modele_etape WHERE id = NEW.etape_id)
     IS DISTINCT FROM (SELECT modele_id FROM modele_etape WHERE id = NEW.depend_de_id) THEN
    RAISE EXCEPTION 'Une étape ne dépend que d''étapes du même modèle.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    WITH RECURSIVE amont(id) AS (
      SELECT NEW.depend_de_id
      UNION
      SELECT d.depend_de_id FROM modele_etape_dependance d JOIN amont a ON d.etape_id = a.id
    )
    SELECT 1 FROM amont WHERE id = NEW.etape_id
  ) THEN
    RAISE EXCEPTION 'Cette dépendance créerait une boucle entre les étapes.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER modele_etape_dependance_controle
  BEFORE INSERT OR UPDATE ON "modele_etape_dependance"
  FOR EACH ROW EXECUTE FUNCTION app_modele_etape_dependance_controle();

-- Un processus porte sur un mandat de l'entité du modèle ; modèle, mandat et
-- période sont figés.
CREATE FUNCTION app_processus_coherent() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.modele_id <> OLD.modele_id OR NEW.mandat_id <> OLD.mandat_id
                           OR NEW.periode <> OLD.periode) THEN
    RAISE EXCEPTION 'Le modèle, le mandat et la période d''un processus ne changent pas.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND (SELECT entite_id FROM modele_processus WHERE id = NEW.modele_id)
       IS DISTINCT FROM (SELECT entite_id FROM mandat WHERE id = NEW.mandat_id) THEN
    RAISE EXCEPTION 'Le modèle de processus n''est pas de l''entité du mandat.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER processus_coherent
  BEFORE INSERT OR UPDATE ON "processus"
  FOR EACH ROW EXECUTE FUNCTION app_processus_coherent();

-- Un processus en cours se termine avec sa dernière tâche ; il repart si une
-- tâche est rouverte. Un processus annulé le reste.
CREATE FUNCTION app_processus_avancement() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id text := coalesce(NEW.processus_id, OLD.processus_id);
  v_ouvertes boolean;
BEGIN
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;
  v_ouvertes := EXISTS (SELECT 1 FROM tache t WHERE t.processus_id = v_id
                        AND t.statut NOT IN ('terminee', 'annulee'));
  UPDATE processus SET statut = 'termine', termine_le = now()
    WHERE id = v_id AND statut = 'en_cours' AND NOT v_ouvertes;
  UPDATE processus SET statut = 'en_cours', termine_le = NULL
    WHERE id = v_id AND statut = 'termine' AND v_ouvertes;
  RETURN NULL;
END;
$$;
CREATE TRIGGER tache_processus_avancement
  AFTER UPDATE OF statut ON "tache"
  FOR EACH ROW WHEN (NEW.processus_id IS NOT NULL)
  EXECUTE FUNCTION app_processus_avancement();

-- 3. Visibilité --------------------------------------------------------------------

-- Modèles : lisibles dans ses entités ; tenus par `processus.gerer`.
ALTER TABLE "modele_processus" ENABLE ROW LEVEL SECURITY;
CREATE POLICY modele_processus_lecture ON "modele_processus" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_entite_autorisee(entite_id) OR app_a_permission('processus.gerer')
  )
);
CREATE POLICY modele_processus_module_actif ON "modele_processus" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY modele_processus_ecriture ON "modele_processus" FOR ALL
  USING (app_est_interne() OR (app_a_permission('processus.gerer') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR (app_a_permission('processus.gerer') AND app_entite_autorisee(entite_id)));

ALTER TABLE "modele_etape" ENABLE ROW LEVEL SECURITY;
CREATE POLICY modele_etape_lecture ON "modele_etape" FOR SELECT USING (
  app_contexte_present() AND EXISTS (SELECT 1 FROM modele_processus m WHERE m.id = modele_id)
);
CREATE POLICY modele_etape_module_actif ON "modele_etape" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY modele_etape_ecriture ON "modele_etape" FOR ALL
  USING (app_est_interne() OR (app_a_permission('processus.gerer')
         AND EXISTS (SELECT 1 FROM modele_processus m WHERE m.id = modele_id)))
  WITH CHECK (app_est_interne() OR (app_a_permission('processus.gerer')
         AND EXISTS (SELECT 1 FROM modele_processus m WHERE m.id = modele_id)));

ALTER TABLE "modele_etape_dependance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY modele_etape_dependance_lecture ON "modele_etape_dependance" FOR SELECT USING (
  app_contexte_present() AND EXISTS (SELECT 1 FROM modele_etape e WHERE e.id = etape_id)
);
CREATE POLICY modele_etape_dependance_module_actif ON "modele_etape_dependance" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY modele_etape_dependance_ecriture ON "modele_etape_dependance" FOR ALL
  USING (app_est_interne() OR (app_a_permission('processus.gerer')
         AND EXISTS (SELECT 1 FROM modele_etape e WHERE e.id = etape_id)))
  WITH CHECK (app_est_interne() OR (app_a_permission('processus.gerer')
         AND EXISTS (SELECT 1 FROM modele_etape e WHERE e.id = etape_id)));

-- Processus : visibles avec leur mandat. Lancés et annulés par `processus.lancer`,
-- par un membre du mandat ou avec le périmètre « tout » des mandats, sur un
-- mandat ni terminé ni suspendu.
CREATE FUNCTION app_processus_lancable(p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_a_permission('processus.lancer') AND EXISTS (
      SELECT 1 FROM mandat d
      WHERE d.id = p_mandat_id AND d.statut NOT IN ('termine', 'suspendu')
        AND (app_perimetre('mandats') = 'tout' OR app_membre_du_mandat(d.id))
    )
  $$;

ALTER TABLE "processus" ENABLE ROW LEVEL SECURITY;
CREATE POLICY processus_lecture ON "processus" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd() OR EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id)
  )
);
CREATE POLICY processus_module_actif ON "processus" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY processus_creation ON "processus" FOR INSERT WITH CHECK (
  app_est_interne() OR (lance_par_id = app_utilisateur_id() AND app_processus_lancable(mandat_id))
);
CREATE POLICY processus_modification ON "processus" FOR UPDATE
  USING (app_est_interne() OR app_processus_lancable(mandat_id))
  WITH CHECK (app_est_interne() OR app_processus_lancable(mandat_id));
CREATE POLICY processus_suppression ON "processus" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));

-- 4. Journal ------------------------------------------------------------------------

CREATE TRIGGER audit_modele_processus        AFTER INSERT OR UPDATE OR DELETE ON "modele_processus"        FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_modele_etape            AFTER INSERT OR UPDATE OR DELETE ON "modele_etape"            FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_modele_etape_dependance AFTER INSERT OR UPDATE OR DELETE ON "modele_etape_dependance" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_processus               AFTER INSERT OR UPDATE OR DELETE ON "processus"               FOR EACH ROW EXECUTE FUNCTION audit_modification();
