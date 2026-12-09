-- CreateEnum
CREATE TYPE "TypeEvenement" AS ENUM ('salarie_entree', 'salarie_sortie', 'actif_immobilise', 'chiffre_affaires_periode', 'sinistre_annonce', 'prime_facturee', 'societe_creee', 'mandat_fiduciaire_nouveau', 'assurance_souscrite', 'assurance_renouvelee', 'audit_securite_realise', 'materiel_facture', 'ticket_classe');

-- CreateEnum
CREATE TYPE "SourceEvenement" AS ENUM ('webapp', 'saisie', 'abacus', 'brokinsoft', 'odoo', 'zammad');

-- CreateEnum
CREATE TYPE "StatutTraitement" AS ENUM ('a_traiter', 'traite', 'erreur');

-- CreateEnum
CREATE TYPE "ActionRegle" AS ENUM ('opportunite', 'tache', 'alerte', 'piece_validation');

-- CreateEnum
CREATE TYPE "StatutDeclenchement" AS ENUM ('cree', 'ignore_sans_consentement', 'ignore_condition', 'ignore_doublon', 'ignore_inactive', 'erreur');

-- CreateEnum
CREATE TYPE "TypeResultatRegle" AS ENUM ('tache', 'opportunite', 'element_validation');

-- CreateEnum
CREATE TYPE "OpportuniteStatut" AS ENUM ('detectee', 'proposee', 'offre_en_cours', 'signee', 'perdue');

-- CreateEnum
CREATE TYPE "OrigineOpportunite" AS ENUM ('regle', 'manuelle', 'recommandation');

-- AlterTable
ALTER TABLE "entite" ADD COLUMN     "responsable_defaut_id" TEXT;

-- CreateTable
CREATE TABLE "evenement_metier" (
    "id" TEXT NOT NULL,
    "type" "TypeEvenement" NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_source_id" TEXT NOT NULL,
    "source" "SourceEvenement" NOT NULL,
    "cle_externe" TEXT NOT NULL,
    "donnees" JSONB NOT NULL,
    "survenu_le" TIMESTAMP(3) NOT NULL,
    "saisi_par_id" TEXT,
    "statut_traitement" "StatutTraitement" NOT NULL DEFAULT 'a_traiter',
    "traite_le" TIMESTAMP(3),
    "erreur" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evenement_metier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regle" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "type_evenement" "TypeEvenement" NOT NULL,
    "entite_source_id" TEXT NOT NULL,
    "entite_cible_id" TEXT NOT NULL,
    "action" "ActionRegle" NOT NULL,
    "parametres" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "modifiee_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "regle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "declenchement_regle" (
    "id" TEXT NOT NULL,
    "regle_id" TEXT NOT NULL,
    "evenement_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_cible_id" TEXT NOT NULL,
    "statut" "StatutDeclenchement" NOT NULL,
    "resultat_type" "TypeResultatRegle",
    "resultat_id" TEXT,
    "details" JSONB,
    "message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "declenchement_regle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opportunite" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "statut" "OpportuniteStatut" NOT NULL DEFAULT 'detectee',
    "origine" "OrigineOpportunite" NOT NULL,
    "declenchement_id" TEXT,
    "recommande_par_id" TEXT,
    "responsable_id" TEXT NOT NULL,
    "montant_estime" DECIMAL(12,2),
    "echeance_suivi" DATE,
    "motif_perte" TEXT,
    "notes" TEXT,
    "change_statut_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "opportunite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evenement_metier_client_id_survenu_le_idx" ON "evenement_metier"("client_id", "survenu_le");

-- CreateIndex
CREATE INDEX "evenement_metier_statut_traitement_idx" ON "evenement_metier"("statut_traitement");

-- CreateIndex
CREATE INDEX "evenement_metier_type_idx" ON "evenement_metier"("type");

-- CreateIndex
CREATE UNIQUE INDEX "evenement_metier_source_cle_externe_key" ON "evenement_metier"("source", "cle_externe");

-- CreateIndex
CREATE UNIQUE INDEX "regle_code_key" ON "regle"("code");

-- CreateIndex
CREATE INDEX "regle_type_evenement_active_idx" ON "regle"("type_evenement", "active");

-- CreateIndex
CREATE INDEX "declenchement_regle_client_id_idx" ON "declenchement_regle"("client_id");

-- CreateIndex
CREATE INDEX "declenchement_regle_entite_cible_id_created_at_idx" ON "declenchement_regle"("entite_cible_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "declenchement_regle_regle_id_evenement_id_key" ON "declenchement_regle"("regle_id", "evenement_id");

-- CreateIndex
CREATE INDEX "opportunite_entite_id_statut_idx" ON "opportunite"("entite_id", "statut");

-- CreateIndex
CREATE INDEX "opportunite_client_id_idx" ON "opportunite"("client_id");

-- CreateIndex
CREATE INDEX "opportunite_responsable_id_statut_idx" ON "opportunite"("responsable_id", "statut");

-- CreateIndex
CREATE INDEX "opportunite_recommande_par_id_idx" ON "opportunite"("recommande_par_id");

-- AddForeignKey
ALTER TABLE "entite" ADD CONSTRAINT "entite_responsable_defaut_id_fkey" FOREIGN KEY ("responsable_defaut_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evenement_metier" ADD CONSTRAINT "evenement_metier_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evenement_metier" ADD CONSTRAINT "evenement_metier_entite_source_id_fkey" FOREIGN KEY ("entite_source_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evenement_metier" ADD CONSTRAINT "evenement_metier_saisi_par_id_fkey" FOREIGN KEY ("saisi_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regle" ADD CONSTRAINT "regle_entite_source_id_fkey" FOREIGN KEY ("entite_source_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regle" ADD CONSTRAINT "regle_entite_cible_id_fkey" FOREIGN KEY ("entite_cible_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regle" ADD CONSTRAINT "regle_modifiee_par_id_fkey" FOREIGN KEY ("modifiee_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "declenchement_regle" ADD CONSTRAINT "declenchement_regle_regle_id_fkey" FOREIGN KEY ("regle_id") REFERENCES "regle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "declenchement_regle" ADD CONSTRAINT "declenchement_regle_evenement_id_fkey" FOREIGN KEY ("evenement_id") REFERENCES "evenement_metier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "declenchement_regle" ADD CONSTRAINT "declenchement_regle_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "declenchement_regle" ADD CONSTRAINT "declenchement_regle_entite_cible_id_fkey" FOREIGN KEY ("entite_cible_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_declenchement_id_fkey" FOREIGN KEY ("declenchement_id") REFERENCES "declenchement_regle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_recommande_par_id_fkey" FOREIGN KEY ("recommande_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ===========================================================================
-- Phase 3, étape 1 : partie écrite à la main (RLS, contraintes, audit).
-- Voir docs/plans/phase-3.md §3, §4 et §10.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Fonctions d'aide. SECURITY DEFINER : elles lisent une table voisine avec les
-- droits du propriétaire pour éviter la récursion entre politiques
-- (evenement_metier ↔ declenchement_regle).
-- ---------------------------------------------------------------------------

-- Vrai si l'entité source de l'événement est une entité de l'acteur.
CREATE OR REPLACE FUNCTION app_evenement_source_autorise(p_evenement_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM evenement_metier e
      WHERE e.id = p_evenement_id AND app_entite_autorisee(e.entite_source_id)
    )
  $$;
REVOKE EXECUTE ON FUNCTION app_evenement_source_autorise(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_evenement_source_autorise(text) TO groupez_app;

-- Vrai si l'événement a déclenché une règle vers une entité de l'acteur :
-- l'entité cible voit l'événement qui lui a créé du travail, rien de plus.
CREATE OR REPLACE FUNCTION app_evenement_cible_autorisee(p_evenement_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM declenchement_regle d
      WHERE d.evenement_id = p_evenement_id
        AND d.statut = 'cree'
        AND app_entite_autorisee(d.entite_cible_id)
    )
  $$;
REVOKE EXECUTE ON FUNCTION app_evenement_cible_autorisee(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_evenement_cible_autorisee(text) TO groupez_app;

-- ---------------------------------------------------------------------------
-- Contraintes métier que Prisma ne décrit pas.
-- ---------------------------------------------------------------------------
ALTER TABLE "regle" ADD CONSTRAINT regle_code_format CHECK (code ~ '^[a-z][a-z0-9_]{2,63}$');
ALTER TABLE "opportunite" ADD CONSTRAINT opportunite_montant_positif CHECK (montant_estime IS NULL OR montant_estime >= 0);
ALTER TABLE "opportunite" ADD CONSTRAINT opportunite_perte_motivee
  CHECK (statut <> 'perdue' OR motif_perte IS NOT NULL);
ALTER TABLE "declenchement_regle" ADD CONSTRAINT declenchement_resultat_coherent
  CHECK ((statut = 'cree') = (resultat_type IS NOT NULL AND resultat_id IS NOT NULL));

-- ---------------------------------------------------------------------------
-- Événements métier : lecture par l'entité source, par l'entité cible d'un
-- déclenchement, par la direction et le back-office (toutes entités), par les
-- acteurs internes et nLPD. Saisie par un collaborateur de l'entité source
-- détenant evenement.saisir ; mise à jour (statut de traitement) et
-- suppression réservées aux acteurs internes et à l'effacement nLPD.
-- ---------------------------------------------------------------------------
ALTER TABLE "evenement_metier" ENABLE ROW LEVEL SECURITY;
CREATE POLICY evenement_metier_lecture ON "evenement_metier" FOR SELECT USING (
  app_peut_lire_client() AND (
    app_est_interne() OR app_est_nlpd()
    OR app_entite_autorisee(entite_source_id)
    OR app_evenement_cible_autorisee(id)
  )
);
CREATE POLICY evenement_metier_insertion ON "evenement_metier" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_a_permission('evenement.saisir') AND app_entite_autorisee(entite_source_id) AND source = 'saisie')
);
CREATE POLICY evenement_metier_modification ON "evenement_metier" FOR UPDATE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer'));
CREATE POLICY evenement_metier_suppression ON "evenement_metier" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));

-- ---------------------------------------------------------------------------
-- Règles : référentiel groupe, lisible par tout acteur authentifié, modifiable
-- avec regle.gerer (ou interne).
-- ---------------------------------------------------------------------------
ALTER TABLE "regle" ENABLE ROW LEVEL SECURITY;
CREATE POLICY regle_lecture ON "regle" FOR SELECT USING (app_contexte_present());
CREATE POLICY regle_ecriture ON "regle" FOR ALL
  USING (app_est_interne() OR app_a_permission('regle.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('regle.gerer'));

-- ---------------------------------------------------------------------------
-- Déclenchements : écrits uniquement par le moteur (acteur systeme) ; lus par
-- l'entité cible, par l'entité source de l'événement, par les acteurs
-- internes et nLPD.
-- ---------------------------------------------------------------------------
ALTER TABLE "declenchement_regle" ENABLE ROW LEVEL SECURITY;
CREATE POLICY declenchement_regle_lecture ON "declenchement_regle" FOR SELECT USING (
  app_peut_lire_client() AND (
    app_est_interne() OR app_est_nlpd()
    OR app_entite_autorisee(entite_cible_id)
    OR app_evenement_source_autorise(evenement_id)
  )
);
CREATE POLICY declenchement_regle_ecriture ON "declenchement_regle" FOR ALL
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_est_interne());

-- ---------------------------------------------------------------------------
-- Opportunités : donnée d'entité. Le collaborateur d'une autre entité qui a
-- recommandé l'opportunité peut la lire (l'application ne lui montre que le
-- statut) et la créer ; seule l'entité cible la modifie.
-- ---------------------------------------------------------------------------
ALTER TABLE "opportunite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY opportunite_lecture ON "opportunite" FOR SELECT USING (
  app_ligne_entite_visible(entite_id)
  OR (app_peut_lire_client() AND recommande_par_id = app_utilisateur_id())
);
CREATE POLICY opportunite_insertion ON "opportunite" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_a_permission('opportunite.gerer') AND (
        app_entite_autorisee(entite_id)
        OR (origine = 'recommandation' AND recommande_par_id = app_utilisateur_id())
     ))
);
CREATE POLICY opportunite_modification ON "opportunite" FOR UPDATE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('opportunite.gerer') AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('opportunite.gerer') AND app_entite_autorisee(entite_id)));
CREATE POLICY opportunite_suppression ON "opportunite" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));

-- ---------------------------------------------------------------------------
-- Journal d'audit automatique.
-- ---------------------------------------------------------------------------
CREATE TRIGGER audit_evenement_metier    AFTER INSERT OR UPDATE OR DELETE ON "evenement_metier"    FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_regle               AFTER INSERT OR UPDATE OR DELETE ON "regle"               FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_declenchement_regle AFTER INSERT OR UPDATE OR DELETE ON "declenchement_regle" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_opportunite         AFTER INSERT OR UPDATE OR DELETE ON "opportunite"         FOR EACH ROW EXECUTE FUNCTION audit_modification();
