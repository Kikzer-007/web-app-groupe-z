-- CreateEnum
CREATE TYPE "Perimetre" AS ENUM ('tout', 'entite', 'equipe', 'clients_attribues', 'mandats_attribues', 'propre');

-- CreateEnum
CREATE TYPE "EffetPermission" AS ENUM ('octroi', 'restriction');

-- AlterTable
ALTER TABLE "permission_utilisateur" ADD COLUMN     "effet" "EffetPermission" NOT NULL DEFAULT 'octroi';

-- CreateTable
CREATE TABLE "role_perimetre" (
    "id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "perimetre" "Perimetre" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_perimetre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "utilisateur_perimetre" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "perimetre" "Perimetre" NOT NULL,
    "motif" TEXT NOT NULL,
    "attribue_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "utilisateur_perimetre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "utilisateur_entite" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "attribue_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "utilisateur_entite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "role_perimetre_role_id_module_key" ON "role_perimetre"("role_id", "module");

-- CreateIndex
CREATE INDEX "utilisateur_perimetre_module_idx" ON "utilisateur_perimetre"("module");

-- CreateIndex
CREATE UNIQUE INDEX "utilisateur_perimetre_utilisateur_id_module_key" ON "utilisateur_perimetre"("utilisateur_id", "module");

-- CreateIndex
CREATE INDEX "utilisateur_entite_entite_id_idx" ON "utilisateur_entite"("entite_id");

-- CreateIndex
CREATE UNIQUE INDEX "utilisateur_entite_utilisateur_id_entite_id_key" ON "utilisateur_entite"("utilisateur_id", "entite_id");

-- AddForeignKey
ALTER TABLE "role_perimetre" ADD CONSTRAINT "role_perimetre_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_perimetre" ADD CONSTRAINT "role_perimetre_module_fkey" FOREIGN KEY ("module") REFERENCES "module"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT "utilisateur_perimetre_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT "utilisateur_perimetre_attribue_par_id_fkey" FOREIGN KEY ("attribue_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT "utilisateur_perimetre_module_fkey" FOREIGN KEY ("module") REFERENCES "module"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur_entite" ADD CONSTRAINT "utilisateur_entite_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur_entite" ADD CONSTRAINT "utilisateur_entite_attribue_par_id_fkey" FOREIGN KEY ("attribue_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateur_entite" ADD CONSTRAINT "utilisateur_entite_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- FMS, lot 0, étape 0.3 (écrit à la main, docs/plans/fms-lot-0.md § 3 et 5) :
-- restrictions individuelles, entités ajoutées, périmètres, et fin des noms de
-- rôle dans les règles de la base. Droits constants : sans ligne, le périmètre
-- est « entite », soit le comportement d'avant.
-- ===========================================================================

-- 1. Contraintes ------------------------------------------------------------

ALTER TABLE "utilisateur_entite" ADD CONSTRAINT utilisateur_entite_motif_non_vide
  CHECK (length(btrim(motif)) >= 3);
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT utilisateur_perimetre_motif_non_vide
  CHECK (length(btrim(motif)) >= 3);

-- Périmètres appliqués à ce jour : fiches clients (et toutes leurs données) et
-- annuaire des collaborateurs (module administration). « equipe » arrive avec
-- les équipes (étape 0.7), « mandats_attribues » avec les mandats (lot 1) :
-- refusés d'ici là plutôt qu'enregistrés sans effet.
ALTER TABLE "role_perimetre" ADD CONSTRAINT role_perimetre_applicable CHECK (
  (module = 'clients' AND perimetre IN ('entite', 'clients_attribues', 'propre'))
  OR (module = 'administration' AND perimetre IN ('tout', 'entite'))
);
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT utilisateur_perimetre_applicable CHECK (
  (module = 'clients' AND perimetre IN ('entite', 'clients_attribues', 'propre'))
  OR (module = 'administration' AND perimetre IN ('tout', 'entite'))
);

-- 2. Contexte et fonctions --------------------------------------------------

-- `app.perimetres` : « module:perimetre,… » (périmètres différents de « entite »).
CREATE OR REPLACE FUNCTION app_perimetres() RETURNS text[]
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(string_to_array(nullif(current_setting('app.perimetres', true), ''), ','), '{}'::text[])
  $$;

-- Périmètre effectif sur un module ; acteurs internes : tout.
CREATE OR REPLACE FUNCTION app_perimetre(p_module text) RETURNS text
  LANGUAGE sql STABLE AS $$
    SELECT CASE
      WHEN app_est_interne() THEN 'tout'
      ELSE coalesce(
        (SELECT split_part(x, ':', 2) FROM unnest(app_perimetres()) AS x
          WHERE split_part(x, ':', 1) = p_module LIMIT 1),
        'entite')
    END
  $$;

-- L'utilisateur courant est-il affecté au client (dans une entité quelconque) ?
-- SECURITY DEFINER : lit `affectation` sans repasser par sa politique.
CREATE OR REPLACE FUNCTION app_affecte_au_client(p_client_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM affectation a
      WHERE a.client_id = p_client_id AND a.utilisateur_id = app_utilisateur_id()
    )
  $$;

-- Une ligne entre-t-elle dans le périmètre de l'utilisateur sur ce module ?
CREATE OR REPLACE FUNCTION app_dans_perimetre(
  p_module text, p_entite_id text, p_client_id text, p_proprietaire_id text
) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_est_interne() OR CASE app_perimetre(p_module)
      WHEN 'tout' THEN true
      WHEN 'entite' THEN p_entite_id IS NULL OR app_entite_autorisee(p_entite_id)
      WHEN 'clients_attribues' THEN p_client_id IS NOT NULL AND app_affecte_au_client(p_client_id)
      WHEN 'propre' THEN p_proprietaire_id IS NOT NULL AND p_proprietaire_id = app_utilisateur_id()
      ELSE false
    END
  $$;

-- Périmètre « clients » appliqué à un client et à toutes ses données. La fiche
-- client est une fiche du groupe : en périmètre « entite », toutes les fiches
-- restent visibles (les données d'entité restent filtrées par entité).
-- « propre » : les fiches que l'utilisateur a créées.
CREATE OR REPLACE FUNCTION app_client_dans_perimetre(p_client_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT p_client_id IS NULL OR app_est_interne() OR app_est_nlpd()
      OR app_perimetre('clients') = 'entite'
      OR app_dans_perimetre('clients', NULL, p_client_id,
           (SELECT c.cree_par_id FROM client c WHERE c.id = p_client_id))
  $$;

CREATE OR REPLACE FUNCTION app_client_de_echeance(p_echeance_id text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT e.client_id FROM echeance e WHERE e.id = p_echeance_id
  $$;

-- 3. Fin des noms de rôle (plan § 5.3) --------------------------------------

-- Lire les données clients : permission `client.lire` (ou nLPD). Corrige aussi
-- le contexte d'un compte en attente, qui ne doit rien lire.
CREATE OR REPLACE FUNCTION app_peut_lire_client() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_contexte_present()
      AND (app_est_interne() OR app_a_permission('client.lire') OR app_est_nlpd())
  $$;

-- « Administrateur » dans les règles de la base = administre les comptes et
-- les référentiels : permission `utilisateur.gerer` (rôle Administrateur seul).
CREATE OR REPLACE FUNCTION app_est_administrateur() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_acteur_type() = 'utilisateur' AND 'utilisateur.gerer' = ANY (app_permissions())
  $$;

-- Journal complet : `audit.lire_tout`.
ALTER POLICY journal_lecture ON "journal_audit" USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_a_permission('audit.lire_tout')
    OR utilisateur_id = app_utilisateur_id()
  )
);

-- Registre des effacements nLPD : ceux qui peuvent supprimer un client.
ALTER POLICY effacement_client_lecture ON "effacement_client" USING (
  app_est_interne() OR app_est_nlpd() OR app_a_permission('client.supprimer')
);

-- Annuaire des collaborateurs : périmètre « tout » du module administration
-- (direction, administrateur), sinon soi-même et les collègues d'entité.
ALTER POLICY utilisateur_lecture ON "utilisateur" USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_perimetre('administration') = 'tout'
    OR id = app_utilisateur_id()
    OR app_partage_entite_avec(id)
  )
);
ALTER POLICY permission_utilisateur_lecture ON "permission_utilisateur" USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_perimetre('administration') = 'tout'
    OR utilisateur_id = app_utilisateur_id()
  )
);
ALTER POLICY utilisateur_role_lecture ON "utilisateur_role" USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_perimetre('administration') = 'tout'
    OR utilisateur_id = app_utilisateur_id()
    OR app_partage_entite_avec(utilisateur_id)
  )
);

DROP FUNCTION app_est_direction();
DROP FUNCTION app_role();

-- Collègue d'entité : par ses rôles ou par une entité ajoutée.
CREATE OR REPLACE FUNCTION app_partage_entite_avec(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1
      FROM utilisateur_role ur
      JOIN role r ON r.id = ur.role_id AND r.actif
      JOIN role_entite re ON re.role_id = ur.role_id
      JOIN entite e ON e.id = re.entite_id
      WHERE ur.utilisateur_id = p_utilisateur_id AND e.code::text = ANY (app_entites())
    ) OR EXISTS (
      SELECT 1
      FROM utilisateur_entite ue
      JOIN entite e ON e.id = ue.entite_id
      WHERE ue.utilisateur_id = p_utilisateur_id AND e.code::text = ANY (app_entites())
    )
  $$;

-- Droits constants : la direction et l'administrateur voyaient tous les
-- collaborateurs par leur nom de rôle ; ils le font désormais par périmètre.
INSERT INTO "role_perimetre" ("id", "role_id", "module", "perimetre")
SELECT gen_random_uuid()::text, r."id", 'administration', 'tout'
FROM "role" r WHERE r."code" IN ('direction', 'administrateur');

-- 4. Périmètre « clients » sur la fiche et toutes ses données ---------------

ALTER POLICY client_lecture ON "client" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(id)
);
ALTER POLICY client_entite_lecture ON "client_entite" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id)
);
ALTER POLICY client_lien_lecture ON "client_lien" USING (
  app_peut_lire_client()
  AND app_client_dans_perimetre(client_source_id) AND app_client_dans_perimetre(client_cible_id)
);
ALTER POLICY consentement_lecture ON "consentement" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id)
);
ALTER POLICY identifiant_externe_lecture ON "identifiant_externe" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id)
);
ALTER POLICY acces_lecture ON "acces" USING (
  app_est_interne()
  OR (client_id IS NOT NULL AND app_client_dans_perimetre(client_id)
      AND (app_est_nlpd() OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))))
  OR (client_id IS NULL AND app_a_permission('acces.interne'))
);
ALTER POLICY activite_lecture ON "activite" USING (
  app_ligne_entite_visible(entite_id) AND app_client_dans_perimetre(client_id)
);
ALTER POLICY affectation_lecture ON "affectation" USING (
  (app_entite_autorisee(entite_id) OR app_est_nlpd()) AND app_client_dans_perimetre(client_id)
);
ALTER POLICY affiliation_sociale_lecture ON "affiliation_sociale" USING (
  app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))
  )
);
ALTER POLICY declenchement_regle_lecture ON "declenchement_regle" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR app_entite_autorisee(entite_cible_id)
    OR app_evenement_source_autorise(evenement_id)
  )
);
ALTER POLICY demande_piece_lecture ON "demande_piece" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id)
  AND (app_est_interne() OR app_est_nlpd() OR app_entite_autorisee(entite_id))
);
ALTER POLICY document_lecture ON "document" USING (
  app_peut_lire_document(entite_id, (sensibilite)::text) AND app_client_dans_perimetre(client_id)
);
ALTER POLICY donnees_entreprise_lecture ON "donnees_entreprise" USING (
  app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))
  )
);
ALTER POLICY echeance_lecture ON "echeance" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id)
  AND (app_est_interne() OR app_est_nlpd() OR app_entite_autorisee(entite_id))
);
ALTER POLICY relance_lecture ON "relance" USING (
  app_client_dans_perimetre(app_client_de_echeance(echeance_id)) AND (
    app_est_interne() OR app_est_nlpd() OR (app_peut_lire_client() AND app_echeance_autorisee(echeance_id))
  )
);
ALTER POLICY element_validation_lecture ON "element_validation" USING (
  app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR (
      app_peut_lire_client() AND app_entite_autorisee(entite_id)
      AND (type <> 'valeur_salaire'::"TypeElementValidation" OR app_a_permission('sensibilite.salaire.lire'))
    )
  )
);
ALTER POLICY evenement_metier_lecture ON "evenement_metier" USING (
  app_peut_lire_client() AND app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR app_entite_autorisee(entite_source_id)
    OR app_evenement_cible_autorisee(id)
  )
);
ALTER POLICY opportunite_lecture ON "opportunite" USING (
  app_client_dans_perimetre(client_id) AND (
    app_ligne_entite_visible(entite_id)
    OR (app_peut_lire_client() AND recommande_par_id = app_utilisateur_id())
  )
);
ALTER POLICY ordre_externe_lecture ON "ordre_externe" USING (
  app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR app_a_permission('sync.lire')
    OR (app_a_permission('validation.traiter') AND app_entite_autorisee(entite_id))
  )
);
ALTER POLICY piece_permanente_lecture ON "piece_permanente" USING (
  app_client_dans_perimetre(client_id) AND (
    app_est_interne() OR app_est_nlpd() OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))
  )
);
-- Tâches : ses propres tâches (responsable, auteur) restent visibles.
ALTER POLICY tache_lecture ON "tache" USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR responsable_id = app_utilisateur_id() OR cree_par_id = app_utilisateur_id()
    OR (client_id IS NOT NULL AND app_ligne_entite_visible(entite_id)
        AND app_client_dans_perimetre(client_id))
  )
);

-- 5. RLS et journal des nouvelles tables -------------------------------------

ALTER TABLE "role_perimetre" ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_perimetre_lecture ON "role_perimetre" FOR SELECT USING (app_contexte_present());
CREATE POLICY role_perimetre_ecriture ON "role_perimetre" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

ALTER TABLE "utilisateur_entite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY utilisateur_entite_lecture ON "utilisateur_entite" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_perimetre('administration') = 'tout'
    OR utilisateur_id = app_utilisateur_id()
  )
);
CREATE POLICY utilisateur_entite_ecriture ON "utilisateur_entite" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

ALTER TABLE "utilisateur_perimetre" ENABLE ROW LEVEL SECURITY;
CREATE POLICY utilisateur_perimetre_lecture ON "utilisateur_perimetre" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_perimetre('administration') = 'tout'
    OR utilisateur_id = app_utilisateur_id()
  )
);
CREATE POLICY utilisateur_perimetre_ecriture ON "utilisateur_perimetre" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

CREATE TRIGGER audit_role_perimetre AFTER INSERT OR UPDATE OR DELETE ON "role_perimetre"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_utilisateur_entite AFTER INSERT OR UPDATE OR DELETE ON "utilisateur_entite"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_utilisateur_perimetre AFTER INSERT OR UPDATE OR DELETE ON "utilisateur_perimetre"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
