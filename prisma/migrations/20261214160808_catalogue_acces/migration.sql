-- CreateEnum
CREATE TYPE "ActionPermission" AS ENUM ('consulter', 'creer', 'modifier', 'supprimer', 'exporter', 'valider', 'attribuer', 'administrer');

-- CreateTable
CREATE TABLE "module" (
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "systeme" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "module_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "permission" (
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" "ActionPermission" NOT NULL,
    "libelle" TEXT NOT NULL,
    "sensible" BOOLEAN NOT NULL DEFAULT false,
    "attribuable_individuellement" BOOLEAN NOT NULL DEFAULT true,
    "reservee_super_admin" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "permission_module_idx" ON "permission"("module");

-- AddForeignKey
ALTER TABLE "permission" ADD CONSTRAINT "permission_module_fkey" FOREIGN KEY ("module") REFERENCES "module"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Catalogue (FMS, lot 0, étape 0.1) : contenu inséré avant la clé étrangère
-- de permission_utilisateur, dont les lignes existantes y font référence.
-- Partie écrite à la main ; voir docs/plans/fms-lot-0.md.
-- ===========================================================================

-- Catalogue des modules et permissions (src/lib/authz/catalogue.ts).
INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('clients', 'Clients', 'Liste des clients, fiche groupe, ouverture d''un client', 10, false),
  ('historique_taches', 'Historique et tâches', 'Historique des activités de la fiche, tâches, « Mes tâches »', 20, false),
  ('documents', 'Documents', 'Dépôt, consultation et suppression des documents', 30, false),
  ('donnees_sensibles', 'Données sensibles', 'Documents et données santé, salaire et fiscal', 40, false),
  ('consentements', 'Consentements', 'Consentements au traitement et au partage des données', 50, false),
  ('evenements', 'Événements', 'Événements métier signalés sur les fiches', 60, false),
  ('pipeline', 'Pipeline', 'Opportunités et recommandations entre entités', 70, false),
  ('echeances_pieces', 'Échéances et pièces', 'Échéances, relances et demandes de pièces au client', 80, false),
  ('validation', 'Validation', 'File de validation des écritures externes et ordres envoyés', 90, false),
  ('dossier_permanent', 'Dossier permanent', 'Numéros d''entreprise, assurances sociales et pièces permanentes', 100, false),
  ('acces_en_ligne', 'Accès en ligne', 'Identifiants et liens Bitwarden des clients et du groupe', 110, false),
  ('regles', 'Règles d''automatisation', 'Règles internes, seuils et déclenchements', 120, false),
  ('journal', 'Journal d''audit', 'Traçabilité des lectures et des modifications', 130, false),
  ('administration', 'Administration des accès', 'Collaborateurs, rôles, permissions et modules', 140, true),
  ('nlpd', 'nLPD', 'Export et effacement des données d''un client, durées de conservation', 150, false)
ON CONFLICT ("code") DO UPDATE SET
  "libelle" = EXCLUDED."libelle",
  "description" = EXCLUDED."description",
  "ordre" = EXCLUDED."ordre",
  "systeme" = EXCLUDED."systeme",
  "updated_at" = CURRENT_TIMESTAMP;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('client.lire', 'clients', 'consulter', 'Consulter les fiches clients', false, true, false),
  ('client.ecrire', 'clients', 'modifier', 'Créer et modifier les fiches clients', false, true, false),
  ('client.supprimer', 'clients', 'supprimer', 'Supprimer des fiches clients', false, true, false),
  ('activite.gerer', 'historique_taches', 'modifier', 'Gérer les activités', false, true, false),
  ('tache.gerer', 'historique_taches', 'modifier', 'Gérer les tâches', false, true, false),
  ('document.lire', 'documents', 'consulter', 'Consulter les documents', false, true, false),
  ('document.ecrire', 'documents', 'creer', 'Déposer des documents', false, true, false),
  ('document.supprimer', 'documents', 'supprimer', 'Supprimer des documents', false, true, false),
  ('sensibilite.sante.lire', 'donnees_sensibles', 'consulter', 'Données sensibles : santé', true, true, false),
  ('sensibilite.salaire.lire', 'donnees_sensibles', 'consulter', 'Données sensibles : salaires', true, true, false),
  ('sensibilite.fiscal.lire', 'donnees_sensibles', 'consulter', 'Données sensibles : fiscal', true, true, false),
  ('consentement.gerer', 'consentements', 'modifier', 'Gérer les consentements', false, true, false),
  ('evenement.saisir', 'evenements', 'creer', 'Signaler un événement métier sur une fiche', false, true, false),
  ('opportunite.gerer', 'pipeline', 'modifier', 'Gérer les opportunités (pipeline) et recommander', false, true, false),
  ('echeance.gerer', 'echeances_pieces', 'modifier', 'Gérer les échéances et leurs relances', false, true, false),
  ('piece.demander', 'echeances_pieces', 'creer', 'Demander des pièces au client et les valider', false, true, false),
  ('validation.traiter', 'validation', 'valider', 'Traiter la file de validation (écritures Abacus)', false, true, false),
  ('sync.lire', 'validation', 'consulter', 'Consulter les ordres externes et les synchronisations', false, true, false),
  ('dossier.gerer', 'dossier_permanent', 'modifier', 'Tenir le dossier permanent (numéros, affiliations sociales, pièces)', false, true, false),
  ('rubrique.gerer', 'dossier_permanent', 'administrer', 'Tenir la liste des pièces du dossier permanent', false, true, false),
  ('acces.gerer', 'acces_en_ligne', 'modifier', 'Gérer les accès en ligne de tous les clients de ses entités', false, true, false),
  ('acces.interne', 'acces_en_ligne', 'administrer', 'Consulter et gérer les accès en ligne du groupe', true, true, false),
  ('regle.lire', 'regles', 'consulter', 'Consulter les règles d''automatisation et leurs déclenchements', false, true, false),
  ('regle.gerer', 'regles', 'administrer', 'Activer les règles d''automatisation et régler leurs seuils', false, true, false),
  ('audit.lire', 'journal', 'consulter', 'Consulter son propre journal d''audit', false, true, false),
  ('audit.lire_tout', 'journal', 'administrer', 'Consulter tout le journal d''audit', false, true, false),
  ('utilisateur.lire', 'administration', 'consulter', 'Consulter les collaborateurs', false, true, false),
  ('utilisateur.gerer', 'administration', 'attribuer', 'Gérer les collaborateurs (rôles, activation, permissions)', false, true, false),
  ('role.gerer', 'administration', 'administrer', 'Gérer les rôles', false, true, true),
  ('nlpd.exporter', 'nlpd', 'exporter', 'nLPD : exporter les données d''un client', true, false, false),
  ('nlpd.effacer', 'nlpd', 'supprimer', 'nLPD : effacer un client', true, false, false)
ON CONFLICT ("code") DO UPDATE SET
  "module" = EXCLUDED."module",
  "action" = EXCLUDED."action",
  "libelle" = EXCLUDED."libelle",
  "sensible" = EXCLUDED."sensible",
  "attribuable_individuellement" = EXCLUDED."attribuable_individuellement",
  "reservee_super_admin" = EXCLUDED."reservee_super_admin",
  "updated_at" = CURRENT_TIMESTAMP;

-- AddForeignKey
ALTER TABLE "permission_utilisateur" ADD CONSTRAINT "permission_utilisateur_permission_fkey" FOREIGN KEY ("permission") REFERENCES "permission"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les codes suivent le format des permissions existantes.
ALTER TABLE "module" ADD CONSTRAINT module_code_format CHECK (code ~ '^[a-z][a-z_]{1,39}$');
ALTER TABLE "module" ADD CONSTRAINT module_libelle_present CHECK (length(btrim(libelle)) > 0);
ALTER TABLE "permission" ADD CONSTRAINT permission_code_format CHECK (code ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$');
ALTER TABLE "permission" ADD CONSTRAINT permission_libelle_present CHECK (length(btrim(libelle)) > 0);
-- Un module système reste toujours actif.
ALTER TABLE "module" ADD CONSTRAINT module_systeme_actif CHECK (NOT systeme OR actif);

-- ---------------------------------------------------------------------------
-- RLS : tout contexte lit le catalogue (menus, administration) ; seuls les
-- migrations et le système l'écrivent. L'activation des modules par le
-- super-administrateur arrive à l'étape 0.5.
-- ---------------------------------------------------------------------------
ALTER TABLE "module" ENABLE ROW LEVEL SECURITY;
CREATE POLICY module_lecture ON "module" FOR SELECT USING (app_contexte_present());
CREATE POLICY module_ecriture ON "module" FOR ALL USING (app_est_interne()) WITH CHECK (app_est_interne());

ALTER TABLE "permission" ENABLE ROW LEVEL SECURITY;
CREATE POLICY permission_lecture ON "permission" FOR SELECT USING (app_contexte_present());
CREATE POLICY permission_ecriture ON "permission" FOR ALL USING (app_est_interne()) WITH CHECK (app_est_interne());

-- Journal : identifiant « code » pour les tables sans colonne id.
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

CREATE TRIGGER audit_module AFTER INSERT OR UPDATE OR DELETE ON "module" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_permission AFTER INSERT OR UPDATE OR DELETE ON "permission" FOR EACH ROW EXECUTE FUNCTION audit_modification();
