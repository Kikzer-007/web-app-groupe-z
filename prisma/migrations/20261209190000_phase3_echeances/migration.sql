-- CreateEnum
CREATE TYPE "TypeEcheance" AS ENUM ('echeance_police', 'delai_resiliation', 'tva', 'bouclement', 'declaration_fiscale', 'renouvellement_contrat', 'fin_contrat', 'autre');

-- CreateEnum
CREATE TYPE "SourceEcheance" AS ENUM ('manuelle', 'regle', 'synchronisation');

-- CreateEnum
CREATE TYPE "EcheanceStatut" AS ENUM ('a_venir', 'en_cours', 'traitee', 'annulee');

-- CreateEnum
CREATE TYPE "DestinataireRelance" AS ENUM ('client', 'collaborateur');

-- CreateEnum
CREATE TYPE "CanalRelance" AS ENUM ('courriel', 'portail', 'tache');

-- CreateEnum
CREATE TYPE "RelanceStatut" AS ENUM ('prevue', 'envoyee', 'echec', 'annulee');

-- CreateEnum
CREATE TYPE "DemandePieceStatut" AS ENUM ('demandee', 'deposee', 'validee', 'refusee');

-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "relance_id" TEXT;

-- CreateTable
CREATE TABLE "echeance" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "type" "TypeEcheance" NOT NULL,
    "libelle" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "source" "SourceEcheance" NOT NULL DEFAULT 'manuelle',
    "reference_externe" TEXT,
    "statut" "EcheanceStatut" NOT NULL DEFAULT 'a_venir',
    "responsable_id" TEXT NOT NULL,
    "relances_client" BOOLEAN NOT NULL DEFAULT true,
    "relances_collaborateur" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "cree_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "echeance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "relance" (
    "id" TEXT NOT NULL,
    "echeance_id" TEXT NOT NULL,
    "destinataire" "DestinataireRelance" NOT NULL,
    "jours_avant" INTEGER NOT NULL,
    "prevue_le" DATE NOT NULL,
    "envoyee_le" TIMESTAMP(3),
    "canal" "CanalRelance" NOT NULL,
    "statut" "RelanceStatut" NOT NULL DEFAULT 'prevue',
    "message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "relance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demande_piece" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "echeance_id" TEXT,
    "libelle" TEXT NOT NULL,
    "categorie_attendue" "DocumentCategorie" NOT NULL,
    "demandee_par_id" TEXT NOT NULL,
    "demandee_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attendue_pour" DATE,
    "statut" "DemandePieceStatut" NOT NULL DEFAULT 'demandee',
    "document_id" TEXT,
    "commentaire_refus" TEXT,
    "traitee_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demande_piece_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "echeance_entite_id_date_idx" ON "echeance"("entite_id", "date");

-- CreateIndex
CREATE INDEX "echeance_client_id_idx" ON "echeance"("client_id");

-- CreateIndex
CREATE INDEX "echeance_responsable_id_statut_idx" ON "echeance"("responsable_id", "statut");

-- CreateIndex
CREATE INDEX "relance_statut_prevue_le_idx" ON "relance"("statut", "prevue_le");

-- CreateIndex
CREATE UNIQUE INDEX "relance_echeance_id_destinataire_jours_avant_key" ON "relance"("echeance_id", "destinataire", "jours_avant");

-- CreateIndex
CREATE UNIQUE INDEX "demande_piece_document_id_key" ON "demande_piece"("document_id");

-- CreateIndex
CREATE INDEX "demande_piece_client_id_statut_idx" ON "demande_piece"("client_id", "statut");

-- CreateIndex
CREATE INDEX "demande_piece_entite_id_idx" ON "demande_piece"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "tache_relance_id_key" ON "tache"("relance_id");

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_relance_id_fkey" FOREIGN KEY ("relance_id") REFERENCES "relance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "echeance" ADD CONSTRAINT "echeance_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "echeance" ADD CONSTRAINT "echeance_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "echeance" ADD CONSTRAINT "echeance_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "echeance" ADD CONSTRAINT "echeance_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "relance" ADD CONSTRAINT "relance_echeance_id_fkey" FOREIGN KEY ("echeance_id") REFERENCES "echeance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_piece" ADD CONSTRAINT "demande_piece_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_piece" ADD CONSTRAINT "demande_piece_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_piece" ADD CONSTRAINT "demande_piece_echeance_id_fkey" FOREIGN KEY ("echeance_id") REFERENCES "echeance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_piece" ADD CONSTRAINT "demande_piece_demandee_par_id_fkey" FOREIGN KEY ("demandee_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_piece" ADD CONSTRAINT "demande_piece_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- ===========================================================================
-- Phase 3, étape 5 : partie écrite à la main (contraintes, RLS, audit).
-- Voir docs/plans/phase-3.md §3.2, §6 et §10.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Contraintes métier que Prisma ne décrit pas.
-- ---------------------------------------------------------------------------
ALTER TABLE "relance" ADD CONSTRAINT relance_jours_positifs CHECK (jours_avant >= 0);
ALTER TABLE "relance" ADD CONSTRAINT relance_envoyee_datee
  CHECK (statut <> 'envoyee' OR envoyee_le IS NOT NULL);
ALTER TABLE "demande_piece" ADD CONSTRAINT demande_piece_refus_commente
  CHECK (statut <> 'refusee' OR commentaire_refus IS NOT NULL);
ALTER TABLE "demande_piece" ADD CONSTRAINT demande_piece_document_present
  CHECK (statut NOT IN ('deposee', 'validee') OR document_id IS NOT NULL);
-- Une tâche vient d'un humain, d'une règle ou d'une relance.
ALTER TABLE "tache" DROP CONSTRAINT tache_origine_connue;
ALTER TABLE "tache" ADD CONSTRAINT tache_origine_connue
  CHECK (cree_par_id IS NOT NULL OR declenchement_id IS NOT NULL OR relance_id IS NOT NULL);

-- ---------------------------------------------------------------------------
-- Fonction d'aide (SECURITY DEFINER) : l'entité d'une échéance est-elle une
-- entité de l'acteur ? Sert aux politiques de la table relance.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_echeance_autorisee(p_echeance_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM echeance e
      WHERE e.id = p_echeance_id AND app_entite_autorisee(e.entite_id)
    )
  $$;
REVOKE EXECUTE ON FUNCTION app_echeance_autorisee(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_echeance_autorisee(text) TO groupez_app;

-- ---------------------------------------------------------------------------
-- Échéances : donnée d'entité. Lecture par l'entité, les acteurs internes et
-- nLPD ; écriture avec echeance.gerer dans l'entité (ou interne, ou nLPD).
-- ---------------------------------------------------------------------------
ALTER TABLE "echeance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY echeance_lecture ON "echeance" FOR SELECT USING (
  app_peut_lire_client() AND (app_est_interne() OR app_est_nlpd() OR app_entite_autorisee(entite_id))
);
CREATE POLICY echeance_ecriture ON "echeance" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('echeance.gerer') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('echeance.gerer') AND app_entite_autorisee(entite_id)));

-- ---------------------------------------------------------------------------
-- Relances : suivent leur échéance. L'envoi (statut, horodatage) est fait par
-- l'acteur système du cron ; le collaborateur de l'entité peut les planifier
-- et les annuler avec son échéance.
-- ---------------------------------------------------------------------------
ALTER TABLE "relance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY relance_lecture ON "relance" FOR SELECT USING (
  app_est_interne() OR app_est_nlpd() OR (app_peut_lire_client() AND app_echeance_autorisee(echeance_id))
);
CREATE POLICY relance_ecriture ON "relance" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('echeance.gerer') AND app_echeance_autorisee(echeance_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('echeance.gerer') AND app_echeance_autorisee(echeance_id)));

-- ---------------------------------------------------------------------------
-- Demandes de pièces : donnée d'entité ; la « collecte commune » d'un client
-- est l'union des demandes des entités du collaborateur. Création et
-- traitement avec piece.demander dans l'entité.
-- ---------------------------------------------------------------------------
ALTER TABLE "demande_piece" ENABLE ROW LEVEL SECURITY;
CREATE POLICY demande_piece_lecture ON "demande_piece" FOR SELECT USING (
  app_peut_lire_client() AND (app_est_interne() OR app_est_nlpd() OR app_entite_autorisee(entite_id))
);
CREATE POLICY demande_piece_ecriture ON "demande_piece" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('piece.demander') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('piece.demander') AND app_entite_autorisee(entite_id)));

-- ---------------------------------------------------------------------------
-- Journal d'audit automatique.
-- ---------------------------------------------------------------------------
CREATE TRIGGER audit_echeance      AFTER INSERT OR UPDATE OR DELETE ON "echeance"      FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_relance       AFTER INSERT OR UPDATE OR DELETE ON "relance"       FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_demande_piece AFTER INSERT OR UPDATE OR DELETE ON "demande_piece" FOR EACH ROW EXECUTE FUNCTION audit_modification();
