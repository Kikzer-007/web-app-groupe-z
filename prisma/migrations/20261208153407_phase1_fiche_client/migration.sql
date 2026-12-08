-- CreateEnum
CREATE TYPE "Sexe" AS ENUM ('femme', 'homme', 'autre');

-- CreateEnum
CREATE TYPE "FormeJuridique" AS ENUM ('entreprise_individuelle', 'sarl', 'sa', 'snc', 'association', 'fondation', 'autre');

-- CreateEnum
CREATE TYPE "Langue" AS ENUM ('fr', 'de', 'it', 'en');

-- CreateEnum
CREATE TYPE "ClientEntiteStatut" AS ENUM ('souhaite', 'actif', 'termine');

-- CreateEnum
CREATE TYPE "TypeLien" AS ENUM ('dirigeant', 'associe', 'conjoint', 'parent', 'enfant', 'societe_mere', 'filiale', 'representant', 'autre');

-- CreateEnum
CREATE TYPE "SystemeExterne" AS ENUM ('brokinsoft', 'abacus', 'odoo', 'zammad');

-- CreateEnum
CREATE TYPE "SourceIdentifiant" AS ENUM ('saisie', 'synchronisation');

-- CreateEnum
CREATE TYPE "CodeConsentement" AS ENUM ('traitement_donnees', 'partage_intra_groupe', 'communication');

-- CreateEnum
CREATE TYPE "ConsentementStatut" AS ENUM ('a_signer', 'signe', 'refuse', 'revoque');

-- CreateEnum
CREATE TYPE "ActiviteType" AS ENUM ('note', 'appel', 'courriel', 'rendez_vous', 'courrier', 'autre');

-- CreateEnum
CREATE TYPE "Priorite" AS ENUM ('basse', 'normale', 'haute');

-- CreateEnum
CREATE TYPE "TacheStatut" AS ENUM ('a_faire', 'en_cours', 'terminee', 'annulee');

-- CreateEnum
CREATE TYPE "DocumentCategorie" AS ENUM ('identite', 'contrat', 'police', 'correspondance', 'comptable', 'fiscal', 'salaire', 'sante', 'consentement', 'autre');

-- CreateEnum
CREATE TYPE "Sensibilite" AS ENUM ('normale', 'sante', 'salaire', 'fiscal');

-- CreateEnum
CREATE TYPE "PointDepartConservation" AS ENUM ('fin_relation', 'date_document');

-- CreateEnum
CREATE TYPE "EffacementStatut" AS ENUM ('planifie', 'partiel', 'termine', 'refuse');

-- AlterEnum
ALTER TYPE "ClientStatut" ADD VALUE 'efface';

-- DropIndex
DROP INDEX "journal_audit_utilisateur_id_idx";

-- AlterTable
ALTER TABLE "client" ADD COLUMN     "adresse_complement" TEXT,
ADD COLUMN     "adresse_numero" TEXT,
ADD COLUMN     "adresse_rue" TEXT,
ADD COLUMN     "cree_par_id" TEXT,
ADD COLUMN     "date_naissance" DATE,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "forme_juridique" "FormeJuridique",
ADD COLUMN     "ide" TEXT,
ADD COLUMN     "langue" "Langue" NOT NULL DEFAULT 'fr',
ADD COLUMN     "localite" TEXT,
ADD COLUMN     "nom_famille" TEXT,
ADD COLUMN     "npa" TEXT,
ADD COLUMN     "pays" TEXT NOT NULL DEFAULT 'CH',
ADD COLUMN     "prenom" TEXT,
ADD COLUMN     "raison_sociale" TEXT,
ADD COLUMN     "remarques" TEXT,
ADD COLUMN     "sexe" "Sexe",
ADD COLUMN     "telephone" TEXT;

-- CreateTable
CREATE TABLE "client_entite" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "statut" "ClientEntiteStatut" NOT NULL DEFAULT 'souhaite',
    "services" TEXT[],
    "depuis" DATE,
    "jusqua" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_entite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_lien" (
    "id" TEXT NOT NULL,
    "client_source_id" TEXT NOT NULL,
    "client_cible_id" TEXT NOT NULL,
    "type" "TypeLien" NOT NULL,
    "libelle" TEXT,
    "depuis" DATE,
    "jusqua" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_lien_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identifiant_externe" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "systeme" "SystemeExterne" NOT NULL,
    "identifiant" TEXT NOT NULL,
    "entite_id" TEXT,
    "source" "SourceIdentifiant" NOT NULL DEFAULT 'saisie',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "identifiant_externe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "texte_consentement" (
    "id" TEXT NOT NULL,
    "code" "CodeConsentement" NOT NULL,
    "version" INTEGER NOT NULL,
    "titre" TEXT NOT NULL,
    "contenu" TEXT NOT NULL,
    "publie_le" DATE NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "texte_consentement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consentement" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "texte_id" TEXT NOT NULL,
    "statut" "ConsentementStatut" NOT NULL DEFAULT 'a_signer',
    "empreinte_texte" TEXT NOT NULL,
    "imprime_le" TIMESTAMP(3),
    "signe_le" DATE,
    "refuse_le" DATE,
    "revoque_le" DATE,
    "motif_revocation" TEXT,
    "enregistre_par_id" TEXT,
    "document_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consentement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activite" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT,
    "type" "ActiviteType" NOT NULL,
    "titre" TEXT NOT NULL,
    "contenu" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "auteur_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache" (
    "id" TEXT NOT NULL,
    "client_id" TEXT,
    "entite_id" TEXT,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "echeance" DATE,
    "priorite" "Priorite" NOT NULL DEFAULT 'normale',
    "statut" "TacheStatut" NOT NULL DEFAULT 'a_faire',
    "responsable_id" TEXT NOT NULL,
    "cree_par_id" TEXT NOT NULL,
    "terminee_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT,
    "nom" TEXT NOT NULL,
    "categorie" "DocumentCategorie" NOT NULL,
    "sensibilite" "Sensibilite" NOT NULL DEFAULT 'normale',
    "mime_type" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "cle_stockage" TEXT NOT NULL,
    "depose_par_id" TEXT NOT NULL,
    "supprime_le" TIMESTAMP(3),
    "conservation_jusqua" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duree_conservation" (
    "id" TEXT NOT NULL,
    "categorie" "DocumentCategorie" NOT NULL,
    "duree_mois" INTEGER NOT NULL,
    "base_legale" TEXT NOT NULL,
    "point_depart" "PointDepartConservation" NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "duree_conservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "effacement_client" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "demande_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "demande_par_id" TEXT,
    "motif" TEXT NOT NULL,
    "statut" "EffacementStatut" NOT NULL DEFAULT 'planifie',
    "execute_le" TIMESTAMP(3),
    "rapport" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "effacement_client_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_entite_entite_id_idx" ON "client_entite"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_entite_client_id_entite_id_key" ON "client_entite"("client_id", "entite_id");

-- CreateIndex
CREATE INDEX "client_lien_client_cible_id_idx" ON "client_lien"("client_cible_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_lien_client_source_id_client_cible_id_type_key" ON "client_lien"("client_source_id", "client_cible_id", "type");

-- CreateIndex
CREATE INDEX "identifiant_externe_client_id_idx" ON "identifiant_externe"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "identifiant_externe_systeme_identifiant_key" ON "identifiant_externe"("systeme", "identifiant");

-- CreateIndex
CREATE UNIQUE INDEX "texte_consentement_code_version_key" ON "texte_consentement"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "consentement_document_id_key" ON "consentement"("document_id");

-- CreateIndex
CREATE INDEX "consentement_client_id_idx" ON "consentement"("client_id");

-- CreateIndex
CREATE INDEX "activite_client_id_date_idx" ON "activite"("client_id", "date");

-- CreateIndex
CREATE INDEX "activite_entite_id_idx" ON "activite"("entite_id");

-- CreateIndex
CREATE INDEX "tache_responsable_id_statut_echeance_idx" ON "tache"("responsable_id", "statut", "echeance");

-- CreateIndex
CREATE INDEX "tache_client_id_idx" ON "tache"("client_id");

-- CreateIndex
CREATE INDEX "tache_entite_id_idx" ON "tache"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_cle_stockage_key" ON "document"("cle_stockage");

-- CreateIndex
CREATE INDEX "document_client_id_categorie_idx" ON "document"("client_id", "categorie");

-- CreateIndex
CREATE INDEX "document_entite_id_idx" ON "document"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "duree_conservation_categorie_key" ON "duree_conservation"("categorie");

-- CreateIndex
CREATE INDEX "effacement_client_client_id_idx" ON "effacement_client"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_ide_key" ON "client"("ide");

-- CreateIndex
CREATE INDEX "client_email_idx" ON "client"("email");

-- CreateIndex
CREATE INDEX "client_nom_famille_date_naissance_idx" ON "client"("nom_famille", "date_naissance");

-- CreateIndex
CREATE INDEX "client_statut_idx" ON "client"("statut");

-- CreateIndex
CREATE INDEX "journal_audit_utilisateur_id_horodatage_idx" ON "journal_audit"("utilisateur_id", "horodatage");

-- AddForeignKey
ALTER TABLE "client" ADD CONSTRAINT "client_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_entite" ADD CONSTRAINT "client_entite_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_entite" ADD CONSTRAINT "client_entite_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_lien" ADD CONSTRAINT "client_lien_client_source_id_fkey" FOREIGN KEY ("client_source_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_lien" ADD CONSTRAINT "client_lien_client_cible_id_fkey" FOREIGN KEY ("client_cible_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identifiant_externe" ADD CONSTRAINT "identifiant_externe_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identifiant_externe" ADD CONSTRAINT "identifiant_externe_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consentement" ADD CONSTRAINT "consentement_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consentement" ADD CONSTRAINT "consentement_texte_id_fkey" FOREIGN KEY ("texte_id") REFERENCES "texte_consentement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consentement" ADD CONSTRAINT "consentement_enregistre_par_id_fkey" FOREIGN KEY ("enregistre_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consentement" ADD CONSTRAINT "consentement_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "document"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activite" ADD CONSTRAINT "activite_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activite" ADD CONSTRAINT "activite_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activite" ADD CONSTRAINT "activite_auteur_id_fkey" FOREIGN KEY ("auteur_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document" ADD CONSTRAINT "document_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document" ADD CONSTRAINT "document_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document" ADD CONSTRAINT "document_depose_par_id_fkey" FOREIGN KEY ("depose_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "effacement_client" ADD CONSTRAINT "effacement_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "effacement_client" ADD CONSTRAINT "effacement_client_demande_par_id_fkey" FOREIGN KEY ("demande_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ===========================================================================
-- Phase 1 : partie écrite à la main (Prisma ne modélise ni RLS, ni triggers,
-- ni extensions). Voir docs/plans/phase-1.md §3 et docs/decisions.md.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Extensions : recherche approchée (trigrammes) et normalisation des accents.
-- Toutes deux « trusted » : le propriétaire de la base peut les créer.
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() est STABLE ; cette enveloppe IMMUTABLE (dictionnaire explicite)
-- permet un index fonctionnel. Même normalisation que src/lib/clients/normaliser.ts.
CREATE OR REPLACE FUNCTION app_normaliser(p_texte text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT trim(regexp_replace(lower(unaccent('unaccent', coalesce(p_texte, ''))), '[^a-z0-9]+', ' ', 'g'))
  $$;

CREATE INDEX client_nom_trgm_idx ON "client" USING gin (app_normaliser(nom) gin_trgm_ops);
CREATE INDEX client_email_lower_idx ON "client" (lower(email));

-- ---------------------------------------------------------------------------
-- Permissions dans le contexte : app.permissions (liste calculée par src/lib/authz,
-- rôle + permissions individuelles). La base applique elle-même sensibilité et nLPD.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_permissions() RETURNS text[]
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(string_to_array(nullif(current_setting('app.permissions', true), ''), ','), '{}'::text[])
  $$;

CREATE OR REPLACE FUNCTION app_a_permission(p_permission text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_contexte_present() AND (app_est_interne() OR p_permission = ANY (app_permissions()))
  $$;

-- Acteur nLPD (administrateur détenant l'export ou l'effacement, Q18) : lit tout le client.
CREATE OR REPLACE FUNCTION app_est_nlpd() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_acteur_type() = 'utilisateur'
       AND ('nlpd.exporter' = ANY (app_permissions()) OR 'nlpd.effacer' = ANY (app_permissions()))
  $$;

-- Données groupe d'un client : tout rôle métier (pas l'administrateur, sauf nLPD) et les acteurs internes.
CREATE OR REPLACE FUNCTION app_peut_lire_client() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_contexte_present() AND (NOT app_est_administrateur() OR app_est_nlpd())
  $$;

CREATE OR REPLACE FUNCTION app_peut_ecrire_client() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_contexte_present() AND (app_est_interne() OR app_a_permission('client.ecrire'))
  $$;

-- Ligne d'entité (activité, tâche, document) : groupe (entite_id nul) ou entité autorisée.
CREATE OR REPLACE FUNCTION app_ligne_entite_visible(p_entite_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_peut_lire_client() AND (
      app_est_interne() OR app_est_nlpd()
      OR p_entite_id IS NULL
      OR app_entite_autorisee(p_entite_id)
    )
  $$;

-- Document : entité + sensibilité (permission sensibilite.<x>.lire).
CREATE OR REPLACE FUNCTION app_peut_lire_document(p_entite_id text, p_sensibilite text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_ligne_entite_visible(p_entite_id) AND (
      app_est_interne() OR app_est_nlpd()
      OR p_sensibilite = 'normale'
      OR app_a_permission('sensibilite.' || p_sensibilite || '.lire')
    )
  $$;

-- ---------------------------------------------------------------------------
-- Clients : politiques réécrites (lecture nLPD pour l'administrateur, écriture
-- par permission client.ecrire, suppression direction / nLPD / interne).
-- ---------------------------------------------------------------------------
DROP POLICY client_lecture ON "client";
DROP POLICY client_insertion ON "client";
DROP POLICY client_modification ON "client";
DROP POLICY client_suppression ON "client";
CREATE POLICY client_lecture ON "client" FOR SELECT USING (app_peut_lire_client());
CREATE POLICY client_insertion ON "client" FOR INSERT WITH CHECK (app_peut_ecrire_client());
CREATE POLICY client_modification ON "client" FOR UPDATE
  USING (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'));
CREATE POLICY client_suppression ON "client" FOR DELETE
  USING (app_est_interne() OR app_a_permission('client.supprimer') OR app_a_permission('nlpd.effacer'));

-- ---------------------------------------------------------------------------
-- Données groupe du client : entités servies, liens, identifiants externes, consentements.
-- ---------------------------------------------------------------------------
ALTER TABLE "client_entite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY client_entite_lecture ON "client_entite" FOR SELECT USING (app_peut_lire_client());
CREATE POLICY client_entite_ecriture ON "client_entite" FOR ALL
  USING (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'));

ALTER TABLE "client_lien" ENABLE ROW LEVEL SECURITY;
CREATE POLICY client_lien_lecture ON "client_lien" FOR SELECT USING (app_peut_lire_client());
CREATE POLICY client_lien_ecriture ON "client_lien" FOR ALL
  USING (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'));

ALTER TABLE "identifiant_externe" ENABLE ROW LEVEL SECURITY;
CREATE POLICY identifiant_externe_lecture ON "identifiant_externe" FOR SELECT USING (app_peut_lire_client());
CREATE POLICY identifiant_externe_ecriture ON "identifiant_externe" FOR ALL
  USING (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'));

-- Textes de consentement : référentiel lisible par tous, publié par l'administrateur.
ALTER TABLE "texte_consentement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY texte_consentement_lecture ON "texte_consentement" FOR SELECT USING (app_contexte_present());
CREATE POLICY texte_consentement_ecriture ON "texte_consentement" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

ALTER TABLE "consentement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY consentement_lecture ON "consentement" FOR SELECT USING (app_peut_lire_client());
CREATE POLICY consentement_ecriture ON "consentement" FOR ALL
  USING (app_a_permission('consentement.gerer') OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_a_permission('consentement.gerer') OR app_a_permission('nlpd.effacer'));

-- ---------------------------------------------------------------------------
-- Données d'entité : activités, tâches, documents.
-- ---------------------------------------------------------------------------
ALTER TABLE "activite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY activite_lecture ON "activite" FOR SELECT USING (app_ligne_entite_visible(entite_id));
CREATE POLICY activite_ecriture ON "activite" FOR ALL
  USING (app_ligne_entite_visible(entite_id) AND (app_a_permission('activite.gerer') OR app_a_permission('nlpd.effacer')))
  WITH CHECK (app_ligne_entite_visible(entite_id) AND app_a_permission('activite.gerer'));

-- Une tâche sans client est personnelle : visible par son responsable et son auteur.
ALTER TABLE "tache" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tache_lecture ON "tache" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR responsable_id = app_utilisateur_id() OR cree_par_id = app_utilisateur_id()
    OR (client_id IS NOT NULL AND app_ligne_entite_visible(entite_id))
  )
);
CREATE POLICY tache_ecriture ON "tache" FOR ALL
  USING (
    app_a_permission('nlpd.effacer') OR (
      app_a_permission('tache.gerer') AND (
        responsable_id = app_utilisateur_id() OR cree_par_id = app_utilisateur_id()
        OR (client_id IS NOT NULL AND app_ligne_entite_visible(entite_id))
      )
    )
  )
  WITH CHECK (
    app_a_permission('tache.gerer') AND (entite_id IS NULL OR app_entite_autorisee(entite_id) OR app_est_interne())
  );

ALTER TABLE "document" ENABLE ROW LEVEL SECURITY;
CREATE POLICY document_lecture ON "document" FOR SELECT
  USING (app_peut_lire_document(entite_id, sensibilite::text));
CREATE POLICY document_insertion ON "document" FOR INSERT
  WITH CHECK (app_peut_lire_document(entite_id, sensibilite::text) AND app_a_permission('document.ecrire'));
CREATE POLICY document_modification ON "document" FOR UPDATE
  USING (app_peut_lire_document(entite_id, sensibilite::text)
         AND (app_a_permission('document.ecrire') OR app_a_permission('nlpd.effacer')))
  WITH CHECK (app_peut_lire_document(entite_id, sensibilite::text)
         AND (app_a_permission('document.ecrire') OR app_a_permission('nlpd.effacer')));
CREATE POLICY document_suppression ON "document" FOR DELETE
  USING (app_peut_lire_document(entite_id, sensibilite::text)
         AND (app_a_permission('document.supprimer') OR app_a_permission('nlpd.effacer')));

-- ---------------------------------------------------------------------------
-- nLPD : durées de conservation (lecture large, écriture nLPD) et effacements.
-- ---------------------------------------------------------------------------
ALTER TABLE "duree_conservation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY duree_conservation_lecture ON "duree_conservation" FOR SELECT USING (app_contexte_present());
CREATE POLICY duree_conservation_ecriture ON "duree_conservation" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer'));

ALTER TABLE "effacement_client" ENABLE ROW LEVEL SECURITY;
CREATE POLICY effacement_client_lecture ON "effacement_client" FOR SELECT
  USING (app_est_interne() OR app_est_nlpd() OR app_est_direction());
CREATE POLICY effacement_client_ecriture ON "effacement_client" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer'));

-- ---------------------------------------------------------------------------
-- Journal d'audit automatique sur chaque nouvelle table.
-- ---------------------------------------------------------------------------
CREATE TRIGGER audit_client_entite       AFTER INSERT OR UPDATE OR DELETE ON "client_entite"       FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_client_lien         AFTER INSERT OR UPDATE OR DELETE ON "client_lien"         FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_identifiant_externe AFTER INSERT OR UPDATE OR DELETE ON "identifiant_externe" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_texte_consentement  AFTER INSERT OR UPDATE OR DELETE ON "texte_consentement"  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_consentement        AFTER INSERT OR UPDATE OR DELETE ON "consentement"        FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_activite            AFTER INSERT OR UPDATE OR DELETE ON "activite"            FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_tache               AFTER INSERT OR UPDATE OR DELETE ON "tache"               FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_document            AFTER INSERT OR UPDATE OR DELETE ON "document"            FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_duree_conservation  AFTER INSERT OR UPDATE OR DELETE ON "duree_conservation"  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_effacement_client   AFTER INSERT OR UPDATE OR DELETE ON "effacement_client"   FOR EACH ROW EXECUTE FUNCTION audit_modification();
