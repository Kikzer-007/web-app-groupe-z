-- CreateEnum
CREATE TYPE "TypeAffiliation" AS ENUM ('laa', 'laa_complementaire', 'indemnites_journalieres', 'allocations_familiales', 'prevoyance_professionnelle');

-- CreateEnum
CREATE TYPE "PlacementAffiliation" AS ENUM ('groupe', 'externe', 'inconnu');

-- CreateEnum
CREATE TYPE "StatutPiecePermanente" AS ENUM ('fournie', 'manquante', 'non_concernee');

-- CreateTable
CREATE TABLE "donnees_entreprise" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "numero_rc" TEXT,
    "numero_ree" TEXT,
    "caisse_compensation" TEXT,
    "numero_membre_avs" TEXT,
    "commune_travail" TEXT,
    "modifie_par_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "donnees_entreprise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "affiliation_sociale" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "type" "TypeAffiliation" NOT NULL,
    "assureur" TEXT NOT NULL,
    "numero_assureur" TEXT,
    "numero_client" TEXT,
    "numero_contrat" TEXT,
    "taux_employe" DECIMAL(6,3),
    "taux_employeur" DECIMAL(6,3),
    "placement" "PlacementAffiliation" NOT NULL DEFAULT 'inconnu',
    "remarque" TEXT,
    "modifie_par_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "affiliation_sociale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubrique_permanente" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT,
    "categorie_document" "DocumentCategorie" NOT NULL,
    "ordre" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rubrique_permanente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "piece_permanente" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "rubrique_id" TEXT NOT NULL,
    "statut" "StatutPiecePermanente" NOT NULL,
    "document_id" TEXT,
    "remarque" TEXT,
    "modifie_par_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "piece_permanente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "donnees_entreprise_client_id_key" ON "donnees_entreprise"("client_id");

-- CreateIndex
CREATE INDEX "donnees_entreprise_entite_id_idx" ON "donnees_entreprise"("entite_id");

-- CreateIndex
CREATE INDEX "affiliation_sociale_client_id_type_idx" ON "affiliation_sociale"("client_id", "type");

-- CreateIndex
CREATE INDEX "affiliation_sociale_entite_id_idx" ON "affiliation_sociale"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "rubrique_permanente_code_key" ON "rubrique_permanente"("code");

-- CreateIndex
CREATE INDEX "rubrique_permanente_active_ordre_idx" ON "rubrique_permanente"("active", "ordre");

-- CreateIndex
CREATE INDEX "piece_permanente_entite_id_idx" ON "piece_permanente"("entite_id");

-- CreateIndex
CREATE INDEX "piece_permanente_document_id_idx" ON "piece_permanente"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "piece_permanente_client_id_rubrique_id_key" ON "piece_permanente"("client_id", "rubrique_id");

-- AddForeignKey
ALTER TABLE "donnees_entreprise" ADD CONSTRAINT "donnees_entreprise_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donnees_entreprise" ADD CONSTRAINT "donnees_entreprise_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donnees_entreprise" ADD CONSTRAINT "donnees_entreprise_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT "affiliation_sociale_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT "affiliation_sociale_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT "affiliation_sociale_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "piece_permanente" ADD CONSTRAINT "piece_permanente_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "piece_permanente" ADD CONSTRAINT "piece_permanente_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "piece_permanente" ADD CONSTRAINT "piece_permanente_rubrique_id_fkey" FOREIGN KEY ("rubrique_id") REFERENCES "rubrique_permanente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "piece_permanente" ADD CONSTRAINT "piece_permanente_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "piece_permanente" ADD CONSTRAINT "piece_permanente_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===========================================================================
-- Dossier permanent : partie écrite à la main (contraintes, RLS, audit).
-- Voir evolutions/fiche-mandat-et-polices.md et docs/decisions.md (14.12.2026).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Contraintes métier que Prisma ne décrit pas.
-- ---------------------------------------------------------------------------
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT affiliation_taux_employe_borne
  CHECK (taux_employe IS NULL OR (taux_employe >= 0 AND taux_employe <= 100));
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT affiliation_taux_employeur_borne
  CHECK (taux_employeur IS NULL OR (taux_employeur >= 0 AND taux_employeur <= 100));
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT affiliation_assureur_present
  CHECK (length(btrim(assureur)) > 0);
-- Une pièce « non concernée » ne porte pas de document.
ALTER TABLE "piece_permanente" ADD CONSTRAINT piece_permanente_non_concernee_sans_document
  CHECK (statut <> 'non_concernee' OR document_id IS NULL);
ALTER TABLE "rubrique_permanente" ADD CONSTRAINT rubrique_code_format
  CHECK (code ~ '^[a-z][a-z0-9_]{1,49}$');
ALTER TABLE "rubrique_permanente" ADD CONSTRAINT rubrique_ordre_positif CHECK (ordre >= 0);
ALTER TABLE "rubrique_permanente" ADD CONSTRAINT rubrique_libelle_present
  CHECK (length(btrim(libelle)) > 0);

-- ---------------------------------------------------------------------------
-- Données d'entité (la fiduciaire) : lues par les collaborateurs de l'entité,
-- écrites par ceux qui détiennent dossier.gerer dans l'entité.
-- ---------------------------------------------------------------------------
ALTER TABLE "donnees_entreprise" ENABLE ROW LEVEL SECURITY;
CREATE POLICY donnees_entreprise_lecture ON "donnees_entreprise" FOR SELECT USING (
  app_est_interne() OR app_est_nlpd()
  OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))
);
CREATE POLICY donnees_entreprise_ecriture ON "donnees_entreprise" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('dossier.gerer') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('dossier.gerer') AND app_entite_autorisee(entite_id)));

ALTER TABLE "affiliation_sociale" ENABLE ROW LEVEL SECURITY;
CREATE POLICY affiliation_sociale_lecture ON "affiliation_sociale" FOR SELECT USING (
  app_est_interne() OR app_est_nlpd()
  OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))
);
CREATE POLICY affiliation_sociale_ecriture ON "affiliation_sociale" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('dossier.gerer') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('dossier.gerer') AND app_entite_autorisee(entite_id)));

ALTER TABLE "piece_permanente" ENABLE ROW LEVEL SECURITY;
CREATE POLICY piece_permanente_lecture ON "piece_permanente" FOR SELECT USING (
  app_est_interne() OR app_est_nlpd()
  OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))
);
CREATE POLICY piece_permanente_ecriture ON "piece_permanente" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('dossier.gerer') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('dossier.gerer') AND app_entite_autorisee(entite_id)));

-- ---------------------------------------------------------------------------
-- Liste des rubriques : référentiel lu par tous, tenu par la direction.
-- ---------------------------------------------------------------------------
ALTER TABLE "rubrique_permanente" ENABLE ROW LEVEL SECURITY;
CREATE POLICY rubrique_permanente_lecture ON "rubrique_permanente" FOR SELECT
  USING (app_contexte_present());
CREATE POLICY rubrique_permanente_ecriture ON "rubrique_permanente" FOR ALL
  USING (app_est_interne() OR app_a_permission('rubrique.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('rubrique.gerer'));

-- ---------------------------------------------------------------------------
-- Journal d'audit automatique.
-- ---------------------------------------------------------------------------
CREATE TRIGGER audit_donnees_entreprise  AFTER INSERT OR UPDATE OR DELETE ON "donnees_entreprise"  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_affiliation_sociale AFTER INSERT OR UPDATE OR DELETE ON "affiliation_sociale" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_rubrique_permanente AFTER INSERT OR UPDATE OR DELETE ON "rubrique_permanente" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_piece_permanente    AFTER INSERT OR UPDATE OR DELETE ON "piece_permanente"    FOR EACH ROW EXECUTE FUNCTION audit_modification();
