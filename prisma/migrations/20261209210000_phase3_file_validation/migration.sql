-- CreateEnum
CREATE TYPE "TypeElementValidation" AS ENUM ('piece_comptable', 'adresse_abacus', 'debiteur_abacus', 'valeur_salaire');

-- CreateEnum
CREATE TYPE "OrigineElement" AS ENUM ('regle', 'manuelle');

-- CreateEnum
CREATE TYPE "StatutElement" AS ENUM ('a_traiter', 'valide', 'modifie', 'rejete');

-- CreateEnum
CREATE TYPE "SystemeOrdre" AS ENUM ('abacus', 'zammad');

-- CreateEnum
CREATE TYPE "StatutOrdre" AS ENUM ('en_attente', 'pris_en_charge', 'confirme', 'echec');

-- CreateTable
CREATE TABLE "element_validation" (
    "id" TEXT NOT NULL,
    "type" "TypeElementValidation" NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "origine" "OrigineElement" NOT NULL,
    "declenchement_id" TEXT,
    "cree_par_id" TEXT,
    "donnees" JSONB NOT NULL,
    "donnees_corrigees" JSONB,
    "statut" "StatutElement" NOT NULL DEFAULT 'a_traiter',
    "traite_par_id" TEXT,
    "traite_le" TIMESTAMP(3),
    "motif" TEXT,
    "ordre_externe_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "element_validation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordre_externe" (
    "id" TEXT NOT NULL,
    "systeme" "SystemeOrdre" NOT NULL,
    "type" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "charge_utile" JSONB NOT NULL,
    "approuve_par_id" TEXT NOT NULL,
    "approuve_le" TIMESTAMP(3) NOT NULL,
    "statut" "StatutOrdre" NOT NULL DEFAULT 'en_attente',
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "reponse" JSONB,
    "windmill_job_id" TEXT,
    "confirme_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ordre_externe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "element_validation_entite_id_statut_created_at_idx" ON "element_validation"("entite_id", "statut", "created_at");

-- CreateIndex
CREATE INDEX "element_validation_client_id_idx" ON "element_validation"("client_id");

-- CreateIndex
CREATE INDEX "element_validation_declenchement_id_idx" ON "element_validation"("declenchement_id");

-- CreateIndex
CREATE INDEX "element_validation_ordre_externe_id_idx" ON "element_validation"("ordre_externe_id");

-- CreateIndex
CREATE INDEX "ordre_externe_statut_created_at_idx" ON "ordre_externe"("statut", "created_at");

-- CreateIndex
CREATE INDEX "ordre_externe_client_id_idx" ON "ordre_externe"("client_id");

-- AddForeignKey
ALTER TABLE "element_validation" ADD CONSTRAINT "element_validation_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "element_validation" ADD CONSTRAINT "element_validation_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "element_validation" ADD CONSTRAINT "element_validation_declenchement_id_fkey" FOREIGN KEY ("declenchement_id") REFERENCES "declenchement_regle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "element_validation" ADD CONSTRAINT "element_validation_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "element_validation" ADD CONSTRAINT "element_validation_traite_par_id_fkey" FOREIGN KEY ("traite_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "element_validation" ADD CONSTRAINT "element_validation_ordre_externe_id_fkey" FOREIGN KEY ("ordre_externe_id") REFERENCES "ordre_externe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordre_externe" ADD CONSTRAINT "ordre_externe_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordre_externe" ADD CONSTRAINT "ordre_externe_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordre_externe" ADD CONSTRAINT "ordre_externe_approuve_par_id_fkey" FOREIGN KEY ("approuve_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;




-- ===========================================================================
-- Phase 3, étape 6 : partie écrite à la main (contraintes, RLS, audit).
-- Voir docs/plans/phase-3.md §3.3, §6, §7 et §10.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Contraintes métier que Prisma ne décrit pas.
-- ---------------------------------------------------------------------------
-- Un élément vient d'une règle (déclenchement) ou d'un collaborateur.
ALTER TABLE "element_validation" ADD CONSTRAINT element_origine_coherente
  CHECK ((origine = 'regle' AND declenchement_id IS NOT NULL)
      OR (origine = 'manuelle' AND cree_par_id IS NOT NULL));
-- Un élément traité porte son valideur et son horodatage ; un élément à traiter, aucun des deux.
ALTER TABLE "element_validation" ADD CONSTRAINT element_traitement_coherent
  CHECK ((statut = 'a_traiter') = (traite_par_id IS NULL AND traite_le IS NULL));
-- Un rejet est motivé.
ALTER TABLE "element_validation" ADD CONSTRAINT element_rejet_motive
  CHECK (statut <> 'rejete' OR motif IS NOT NULL);
-- Valider ou modifier crée toujours un ordre ; modifier garde les données corrigées.
ALTER TABLE "element_validation" ADD CONSTRAINT element_ordre_present
  CHECK (statut NOT IN ('valide', 'modifie') OR ordre_externe_id IS NOT NULL);
ALTER TABLE "element_validation" ADD CONSTRAINT element_modifie_corrige
  CHECK (statut <> 'modifie' OR donnees_corrigees IS NOT NULL);
-- Un ordre confirmé est daté ; les tentatives ne sont jamais négatives.
ALTER TABLE "ordre_externe" ADD CONSTRAINT ordre_confirme_date
  CHECK ((statut = 'confirme') = (confirme_le IS NOT NULL));
ALTER TABLE "ordre_externe" ADD CONSTRAINT ordre_tentatives_positives CHECK (tentatives >= 0);

-- ---------------------------------------------------------------------------
-- File de validation : donnée d'entité (la fiduciaire). Les valeurs de salaire
-- exigent en plus la permission « sensibilité salaire ». Le moteur de règles
-- (acteur système) crée les éléments proposés ; un collaborateur détenant
-- validation.traiter dans l'entité saisit, valide, corrige ou rejette.
-- ---------------------------------------------------------------------------
ALTER TABLE "element_validation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY element_validation_lecture ON "element_validation" FOR SELECT USING (
  app_est_interne() OR app_est_nlpd()
  OR (app_peut_lire_client() AND app_entite_autorisee(entite_id)
      AND (type <> 'valeur_salaire' OR app_a_permission('sensibilite.salaire.lire')))
);
CREATE POLICY element_validation_ecriture ON "element_validation" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('validation.traiter') AND app_entite_autorisee(entite_id)
             AND (type <> 'valeur_salaire' OR app_a_permission('sensibilite.salaire.lire'))))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('validation.traiter') AND app_entite_autorisee(entite_id)
             AND (type <> 'valeur_salaire' OR app_a_permission('sensibilite.salaire.lire'))));

-- ---------------------------------------------------------------------------
-- Ordres externes : créés par le valideur, consommés et mis à jour par
-- l'acteur de service (Windmill). Lecture par sync.lire (administrateur) et
-- par l'entité qui a validé.
-- ---------------------------------------------------------------------------
ALTER TABLE "ordre_externe" ENABLE ROW LEVEL SECURITY;
CREATE POLICY ordre_externe_lecture ON "ordre_externe" FOR SELECT USING (
  app_est_interne() OR app_est_nlpd() OR app_a_permission('sync.lire')
  OR (app_a_permission('validation.traiter') AND app_entite_autorisee(entite_id))
);
CREATE POLICY ordre_externe_creation ON "ordre_externe" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_a_permission('validation.traiter') AND app_entite_autorisee(entite_id)
      AND approuve_par_id = app_utilisateur_id() AND statut = 'en_attente')
);
CREATE POLICY ordre_externe_mise_a_jour ON "ordre_externe" FOR UPDATE
  USING (app_est_interne()) WITH CHECK (app_est_interne());
CREATE POLICY ordre_externe_suppression ON "ordre_externe" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));

-- ---------------------------------------------------------------------------
-- Journal d'audit automatique.
-- ---------------------------------------------------------------------------
CREATE TRIGGER audit_element_validation AFTER INSERT OR UPDATE OR DELETE ON "element_validation" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_ordre_externe      AFTER INSERT OR UPDATE OR DELETE ON "ordre_externe"      FOR EACH ROW EXECUTE FUNCTION audit_modification();
