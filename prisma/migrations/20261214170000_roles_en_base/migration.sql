-- ===========================================================================
-- FMS, lot 0, étape 0.2 : rôles en base, plusieurs rôles par utilisateur.
-- Écrite à la main (docs/plans/fms-lot-0.md). Droits constants : chaque
-- utilisateur garde exactement les permissions et entités de son rôle.
-- ===========================================================================

-- 1. Le code du rôle devient un texte (fin de l'énumération RoleCode).
ALTER TABLE "role" ALTER COLUMN "code" SET DATA TYPE TEXT USING "code"::text;
DROP TYPE "RoleCode";
ALTER TABLE "role"
  ADD COLUMN "actif" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "systeme" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "role" ADD CONSTRAINT role_code_format CHECK (code ~ '^[a-z][a-z_]{1,39}$');
ALTER TABLE "role" ADD CONSTRAINT role_libelle_present CHECK (length(btrim(libelle)) > 0);
UPDATE "role" SET "systeme" = true
  WHERE "code" IN ('courtier', 'fiduciaire', 'informaticien', 'back_office', 'direction', 'administrateur');

-- 2. Permissions des rôles.
CREATE TABLE "role_permission" (
    "id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "role_permission_role_id_permission_key" ON "role_permission"("role_id", "permission");
CREATE INDEX "role_permission_permission_idx" ON "role_permission"("permission");
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_fkey" FOREIGN KEY ("permission") REFERENCES "permission"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rôles de départ : la matrice du code au 14.12.2026 (src/lib/authz/permissions.ts,
-- ROLES_DE_DEPART). Sans effet sur une base vide (les rôles viennent du seed).
INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('courtier', 'client.lire'),
  ('courtier', 'client.ecrire'),
  ('courtier', 'utilisateur.lire'),
  ('courtier', 'audit.lire'),
  ('courtier', 'activite.gerer'),
  ('courtier', 'tache.gerer'),
  ('courtier', 'document.lire'),
  ('courtier', 'document.ecrire'),
  ('courtier', 'consentement.gerer'),
  ('courtier', 'evenement.saisir'),
  ('courtier', 'opportunite.gerer'),
  ('courtier', 'echeance.gerer'),
  ('courtier', 'piece.demander'),
  ('courtier', 'sensibilite.sante.lire'),
  ('fiduciaire', 'client.lire'),
  ('fiduciaire', 'client.ecrire'),
  ('fiduciaire', 'utilisateur.lire'),
  ('fiduciaire', 'audit.lire'),
  ('fiduciaire', 'activite.gerer'),
  ('fiduciaire', 'tache.gerer'),
  ('fiduciaire', 'document.lire'),
  ('fiduciaire', 'document.ecrire'),
  ('fiduciaire', 'consentement.gerer'),
  ('fiduciaire', 'evenement.saisir'),
  ('fiduciaire', 'opportunite.gerer'),
  ('fiduciaire', 'echeance.gerer'),
  ('fiduciaire', 'piece.demander'),
  ('fiduciaire', 'sensibilite.salaire.lire'),
  ('fiduciaire', 'sensibilite.fiscal.lire'),
  ('fiduciaire', 'validation.traiter'),
  ('fiduciaire', 'dossier.gerer'),
  ('informaticien', 'client.lire'),
  ('informaticien', 'client.ecrire'),
  ('informaticien', 'utilisateur.lire'),
  ('informaticien', 'audit.lire'),
  ('informaticien', 'activite.gerer'),
  ('informaticien', 'tache.gerer'),
  ('informaticien', 'document.lire'),
  ('informaticien', 'document.ecrire'),
  ('informaticien', 'consentement.gerer'),
  ('informaticien', 'evenement.saisir'),
  ('informaticien', 'opportunite.gerer'),
  ('informaticien', 'echeance.gerer'),
  ('informaticien', 'piece.demander'),
  ('back_office', 'client.lire'),
  ('back_office', 'client.ecrire'),
  ('back_office', 'utilisateur.lire'),
  ('back_office', 'audit.lire'),
  ('back_office', 'activite.gerer'),
  ('back_office', 'tache.gerer'),
  ('back_office', 'document.lire'),
  ('back_office', 'document.ecrire'),
  ('back_office', 'consentement.gerer'),
  ('back_office', 'evenement.saisir'),
  ('back_office', 'opportunite.gerer'),
  ('back_office', 'echeance.gerer'),
  ('back_office', 'piece.demander'),
  ('back_office', 'document.supprimer'),
  ('back_office', 'regle.lire'),
  ('back_office', 'dossier.gerer'),
  ('direction', 'client.lire'),
  ('direction', 'client.ecrire'),
  ('direction', 'utilisateur.lire'),
  ('direction', 'audit.lire'),
  ('direction', 'activite.gerer'),
  ('direction', 'tache.gerer'),
  ('direction', 'document.lire'),
  ('direction', 'document.ecrire'),
  ('direction', 'consentement.gerer'),
  ('direction', 'evenement.saisir'),
  ('direction', 'opportunite.gerer'),
  ('direction', 'echeance.gerer'),
  ('direction', 'piece.demander'),
  ('direction', 'document.supprimer'),
  ('direction', 'client.supprimer'),
  ('direction', 'audit.lire_tout'),
  ('direction', 'regle.lire'),
  ('direction', 'regle.gerer'),
  ('direction', 'rubrique.gerer'),
  ('direction', 'acces.gerer'),
  ('administrateur', 'utilisateur.lire'),
  ('administrateur', 'utilisateur.gerer'),
  ('administrateur', 'role.gerer'),
  ('administrateur', 'audit.lire'),
  ('administrateur', 'audit.lire_tout'),
  ('administrateur', 'nlpd.exporter'),
  ('administrateur', 'nlpd.effacer'),
  ('administrateur', 'regle.lire'),
  ('administrateur', 'regle.gerer'),
  ('administrateur', 'sync.lire'),
  ('administrateur', 'rubrique.gerer'),
  ('administrateur', 'acces.gerer'),
  ('administrateur', 'acces.interne')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role";

-- 3. Rôles des utilisateurs (plusieurs possibles), repris du rôle unique.
CREATE TABLE "utilisateur_role" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "motif" TEXT,
    "attribue_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "utilisateur_role_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "utilisateur_role_utilisateur_id_role_id_key" ON "utilisateur_role"("utilisateur_id", "role_id");
CREATE INDEX "utilisateur_role_role_id_idx" ON "utilisateur_role"("role_id");
ALTER TABLE "utilisateur_role" ADD CONSTRAINT "utilisateur_role_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "utilisateur_role" ADD CONSTRAINT "utilisateur_role_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utilisateur_role" ADD CONSTRAINT "utilisateur_role_attribue_par_id_fkey" FOREIGN KEY ("attribue_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "utilisateur_role" ADD CONSTRAINT utilisateur_role_motif_non_vide
  CHECK (motif IS NULL OR length(btrim(motif)) >= 3);

INSERT INTO "utilisateur_role" ("id", "utilisateur_id", "role_id", "motif")
SELECT gen_random_uuid()::text, u."id", u."role_id", 'Reprise du rôle unique (lot 0, étape 0.2)'
FROM "utilisateur" u
WHERE u."role_id" IS NOT NULL;

ALTER TABLE "utilisateur" DROP CONSTRAINT "utilisateur_role_id_fkey";
DROP INDEX "utilisateur_role_id_idx";
ALTER TABLE "utilisateur" DROP COLUMN "role_id";

-- 4. Contexte RLS : `app.roles` (liste) remplace `app.role`. Un contexte
--    utilisateur exige un identifiant, plus un rôle : un compte en attente
--    (sans rôle) n'a aucune permission ni entité, mais peut écrire son
--    événement de connexion au journal. Les fonctions administrateur et
--    direction gardent leur sens (rôle présent parmi ceux de l'utilisateur)
--    jusqu'à leur remplacement par des permissions (étape 0.3).
CREATE OR REPLACE FUNCTION app_roles() RETURNS text[]
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(string_to_array(nullif(current_setting('app.roles', true), ''), ','), '{}'::text[])
  $$;

CREATE OR REPLACE FUNCTION app_role() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT array_to_string(app_roles(), ',') $$;

CREATE OR REPLACE FUNCTION app_contexte_present() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT (app_acteur_type() = 'utilisateur' AND app_utilisateur_id() <> '')
        OR app_acteur_type() IN ('service', 'systeme')
  $$;

CREATE OR REPLACE FUNCTION app_est_administrateur() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_acteur_type() = 'utilisateur' AND 'administrateur' = ANY (app_roles())
  $$;

CREATE OR REPLACE FUNCTION app_est_direction() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_acteur_type() = 'utilisateur' AND 'direction' = ANY (app_roles())
  $$;

-- Collègue d'entité : une entité commune, par l'un quelconque de ses rôles.
CREATE OR REPLACE FUNCTION app_partage_entite_avec(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1
      FROM utilisateur_role ur
      JOIN role r ON r.id = ur.role_id AND r.actif
      JOIN role_entite re ON re.role_id = ur.role_id
      JOIN entite e ON e.id = re.entite_id
      WHERE ur.utilisateur_id = p_utilisateur_id AND e.code::text = ANY (app_entites())
    )
  $$;

-- 5. RLS et journal, comme role, role_entite et permission_utilisateur.
ALTER TABLE "role_permission" ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_permission_lecture ON "role_permission" FOR SELECT USING (app_contexte_present());
CREATE POLICY role_permission_ecriture ON "role_permission" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

ALTER TABLE "utilisateur_role" ENABLE ROW LEVEL SECURITY;
CREATE POLICY utilisateur_role_lecture ON "utilisateur_role" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_est_direction()
    OR utilisateur_id = app_utilisateur_id()
    OR app_partage_entite_avec(utilisateur_id)
  )
);
CREATE POLICY utilisateur_role_ecriture ON "utilisateur_role" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

CREATE TRIGGER audit_role_permission AFTER INSERT OR UPDATE OR DELETE ON "role_permission"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_utilisateur_role AFTER INSERT OR UPDATE OR DELETE ON "utilisateur_role"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
