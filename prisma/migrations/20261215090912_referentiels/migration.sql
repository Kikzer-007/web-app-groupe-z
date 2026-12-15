-- CreateEnum
CREATE TYPE "UnitePrestation" AS ENUM ('heure', 'forfait');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FormeJuridique" ADD VALUE 'societe_commandite';
ALTER TYPE "FormeJuridique" ADD VALUE 'societe_commandite_actions';
ALTER TYPE "FormeJuridique" ADD VALUE 'cooperative';
ALTER TYPE "FormeJuridique" ADD VALUE 'succursale';
ALTER TYPE "FormeJuridique" ADD VALUE 'entreprise_publique';

-- AlterTable
ALTER TABLE "client" ADD COLUMN     "canton" TEXT;

-- CreateTable
CREATE TABLE "equipe" (
    "id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "responsable_id" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "equipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prestation" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "unite" "UnitePrestation" NOT NULL DEFAULT 'heure',
    "tarif_horaire_vente" DECIMAL(8,2),
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prestation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "niveau_competence" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "rang" INTEGER NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "niveau_competence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canton" (
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,

    CONSTRAINT "canton_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "equipe_responsable_id_idx" ON "equipe"("responsable_id");

-- CreateIndex
CREATE UNIQUE INDEX "equipe_entite_id_libelle_key" ON "equipe"("entite_id", "libelle");

-- CreateIndex
CREATE UNIQUE INDEX "prestation_code_key" ON "prestation"("code");

-- CreateIndex
CREATE INDEX "prestation_entite_id_actif_ordre_idx" ON "prestation"("entite_id", "actif", "ordre");

-- CreateIndex
CREATE UNIQUE INDEX "niveau_competence_code_key" ON "niveau_competence"("code");

-- CreateIndex
CREATE UNIQUE INDEX "niveau_competence_rang_key" ON "niveau_competence"("rang");

-- AddForeignKey
ALTER TABLE "client" ADD CONSTRAINT "client_canton_fkey" FOREIGN KEY ("canton") REFERENCES "canton"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipe" ADD CONSTRAINT "equipe_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipe" ADD CONSTRAINT "equipe_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestation" ADD CONSTRAINT "prestation_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- FMS lot 0, étape 0.6 : référentiels (écrit à la main).
-- ===========================================================================

-- Permission « referentiel.gerer » (npm run acces:catalogue-sql), donnée aux
-- rôles de départ direction et administrateur.
INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('referentiel.gerer', 'administration', 'administrer', 'Tenir les référentiels (équipes, prestations, niveaux de compétence)', false, true, false)
ON CONFLICT ("code") DO UPDATE SET
  "module" = EXCLUDED."module",
  "action" = EXCLUDED."action",
  "libelle" = EXCLUDED."libelle",
  "updated_at" = CURRENT_TIMESTAMP;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'referentiel.gerer'
FROM "role" r
WHERE r."code" IN ('direction', 'administrateur')
ON CONFLICT DO NOTHING;

-- Garde-fous.
ALTER TABLE "equipe" ADD CONSTRAINT "equipe_libelle_non_vide" CHECK (length(trim("libelle")) >= 2);
ALTER TABLE "prestation" ADD CONSTRAINT "prestation_code_format" CHECK ("code" ~ '^[a-z][a-z0-9_]{1,39}$');
ALTER TABLE "prestation" ADD CONSTRAINT "prestation_libelle_non_vide" CHECK (length(trim("libelle")) >= 2);
ALTER TABLE "prestation" ADD CONSTRAINT "prestation_tarif_positif" CHECK ("tarif_horaire_vente" IS NULL OR "tarif_horaire_vente" >= 0);
ALTER TABLE "niveau_competence" ADD CONSTRAINT "niveau_competence_code_format" CHECK ("code" ~ '^[a-z][a-z0-9_]{1,39}$');
ALTER TABLE "niveau_competence" ADD CONSTRAINT "niveau_competence_rang_positif" CHECK ("rang" >= 0);

-- Référentiels lus par tout contexte, tenus avec « referentiel.gerer ».
ALTER TABLE "equipe" ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipe_lecture ON "equipe" FOR SELECT USING (app_contexte_present());
CREATE POLICY equipe_ecriture ON "equipe" FOR ALL
  USING (app_est_interne() OR app_a_permission('referentiel.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('referentiel.gerer'));

ALTER TABLE "prestation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY prestation_lecture ON "prestation" FOR SELECT USING (app_contexte_present());
CREATE POLICY prestation_ecriture ON "prestation" FOR ALL
  USING (app_est_interne() OR app_a_permission('referentiel.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('referentiel.gerer'));

ALTER TABLE "niveau_competence" ENABLE ROW LEVEL SECURITY;
CREATE POLICY niveau_competence_lecture ON "niveau_competence" FOR SELECT USING (app_contexte_present());
CREATE POLICY niveau_competence_ecriture ON "niveau_competence" FOR ALL
  USING (app_est_interne() OR app_a_permission('referentiel.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('referentiel.gerer'));

-- Cantons : lecture seule (aucune politique d'écriture : migration seulement).
ALTER TABLE "canton" ENABLE ROW LEVEL SECURITY;
CREATE POLICY canton_lecture ON "canton" FOR SELECT USING (app_contexte_present());

-- Journal d'audit automatique.
CREATE TRIGGER audit_equipe            AFTER INSERT OR UPDATE OR DELETE ON "equipe"            FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_prestation        AFTER INSERT OR UPDATE OR DELETE ON "prestation"        FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_niveau_competence AFTER INSERT OR UPDATE OR DELETE ON "niveau_competence" FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- Niveaux de compétence de départ.
INSERT INTO "niveau_competence" ("id", "code", "libelle", "rang", "updated_at") VALUES
  (gen_random_uuid()::text, 'ne_maitrise_pas', 'Ne maîtrise pas', 0, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'en_formation', 'En formation', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'avec_supervision', 'Avec supervision', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'autonome', 'Autonome', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'peut_controler', 'Peut contrôler', 4, CURRENT_TIMESTAMP);

-- Les 26 cantons.
INSERT INTO "canton" ("code", "libelle") VALUES
  ('AG', 'Argovie'), ('AI', 'Appenzell Rhodes-Intérieures'), ('AR', 'Appenzell Rhodes-Extérieures'),
  ('BE', 'Berne'), ('BL', 'Bâle-Campagne'), ('BS', 'Bâle-Ville'), ('FR', 'Fribourg'),
  ('GE', 'Genève'), ('GL', 'Glaris'), ('GR', 'Grisons'), ('JU', 'Jura'), ('LU', 'Lucerne'),
  ('NE', 'Neuchâtel'), ('NW', 'Nidwald'), ('OW', 'Obwald'), ('SG', 'Saint-Gall'),
  ('SH', 'Schaffhouse'), ('SO', 'Soleure'), ('SZ', 'Schwytz'), ('TG', 'Thurgovie'),
  ('TI', 'Tessin'), ('UR', 'Uri'), ('VD', 'Vaud'), ('VS', 'Valais'), ('ZG', 'Zoug'),
  ('ZH', 'Zurich');
