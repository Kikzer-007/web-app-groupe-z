-- CreateEnum
CREATE TYPE "EntiteCode" AS ENUM ('courtage', 'fiduciaire', 'informatique');

-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('courtier', 'fiduciaire', 'informaticien', 'back_office', 'direction', 'administrateur');

-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('personne', 'societe');

-- CreateEnum
CREATE TYPE "ClientStatut" AS ENUM ('prospect', 'actif', 'inactif');

-- CreateEnum
CREATE TYPE "RoleAffectation" AS ENUM ('conseiller_principal', 'conseiller', 'gestionnaire');

-- CreateEnum
CREATE TYPE "ActeurType" AS ENUM ('utilisateur', 'service', 'systeme');

-- CreateEnum
CREATE TYPE "ActionAudit" AS ENUM ('connexion', 'deconnexion', 'connexion_refusee', 'acces_refuse', 'lecture', 'creation', 'modification', 'suppression');

-- CreateTable
CREATE TABLE "entite" (
    "id" TEXT NOT NULL,
    "code" "EntiteCode" NOT NULL,
    "nom" TEXT NOT NULL,
    "couleur" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" TEXT NOT NULL,
    "code" "RoleCode" NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_entite" (
    "role_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,

    CONSTRAINT "role_entite_pkey" PRIMARY KEY ("role_id","entite_id")
);

-- CreateTable
CREATE TABLE "utilisateur" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "entra_object_id" TEXT,
    "role_id" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT false,
    "derniere_connexion" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client" (
    "id" TEXT NOT NULL,
    "numero_groupe" TEXT NOT NULL,
    "type" "ClientType" NOT NULL,
    "nom" TEXT NOT NULL,
    "statut" "ClientStatut" NOT NULL DEFAULT 'prospect',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "affectation" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "role" "RoleAffectation" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "affectation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_audit" (
    "id" TEXT NOT NULL,
    "horodatage" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acteur_type" "ActeurType" NOT NULL,
    "utilisateur_id" TEXT,
    "acteur_libelle" TEXT,
    "action" "ActionAudit" NOT NULL,
    "ressource" TEXT NOT NULL,
    "ressource_id" TEXT,
    "client_id" TEXT,
    "entite_id" TEXT,
    "avant" JSONB,
    "apres" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,
    "requete_id" TEXT,

    CONSTRAINT "journal_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "entite_code_key" ON "entite"("code");

-- CreateIndex
CREATE UNIQUE INDEX "role_code_key" ON "role"("code");

-- CreateIndex
CREATE UNIQUE INDEX "utilisateur_email_key" ON "utilisateur"("email");

-- CreateIndex
CREATE UNIQUE INDEX "utilisateur_entra_object_id_key" ON "utilisateur"("entra_object_id");

-- CreateIndex
CREATE INDEX "utilisateur_role_id_idx" ON "utilisateur"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_numero_groupe_key" ON "client"("numero_groupe");

-- CreateIndex
CREATE INDEX "affectation_client_id_idx" ON "affectation"("client_id");

-- CreateIndex
CREATE INDEX "affectation_entite_id_idx" ON "affectation"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "affectation_utilisateur_id_client_id_entite_id_key" ON "affectation"("utilisateur_id", "client_id", "entite_id");

-- CreateIndex
CREATE INDEX "journal_audit_horodatage_idx" ON "journal_audit"("horodatage");

-- CreateIndex
CREATE INDEX "journal_audit_utilisateur_id_idx" ON "journal_audit"("utilisateur_id");

-- CreateIndex
CREATE INDEX "journal_audit_ressource_ressource_id_idx" ON "journal_audit"("ressource", "ressource_id");

-- CreateIndex
CREATE INDEX "journal_audit_client_id_idx" ON "journal_audit"("client_id");

-- AddForeignKey
ALTER TABLE "role_entite" ADD CONSTRAINT "role_entite_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_entite" ADD CONSTRAINT "role_entite_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur" ADD CONSTRAINT "utilisateur_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affectation" ADD CONSTRAINT "affectation_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affectation" ADD CONSTRAINT "affectation_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affectation" ADD CONSTRAINT "affectation_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE SET NULL ON UPDATE CASCADE;
