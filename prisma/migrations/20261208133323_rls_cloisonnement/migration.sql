-- Row Level Security : cloisonnement par entité, appliqué en base.
--
-- Le contexte d'accès est posé par l'application sur chaque transaction
-- (src/lib/db) via set_config('app.*', ..., true) :
--   app.acteur_type     utilisateur | service | systeme
--   app.utilisateur_id  id de l'utilisateur (vide pour service/systeme)
--   app.role            code du rôle (courtier, fiduciaire, ..., service, systeme)
--   app.entites         codes d'entités autorisées, séparés par des virgules
--
-- Sans contexte, toutes les politiques renvoient faux : le rôle groupez_app
-- ne voit rien et n'écrit rien. Le propriétaire (groupez_migrator) n'est pas
-- soumis à RLS (migrations, seed).

-- ---------------------------------------------------------------------------
-- Fonctions utilitaires (STABLE : évaluées une fois par requête)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app_acteur_type() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.acteur_type', true), '') $$;

CREATE OR REPLACE FUNCTION app_utilisateur_id() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.utilisateur_id', true), '') $$;

CREATE OR REPLACE FUNCTION app_role() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.role', true), '') $$;

CREATE OR REPLACE FUNCTION app_entites() RETURNS text[]
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(string_to_array(nullif(current_setting('app.entites', true), ''), ','), '{}'::text[])
  $$;

-- Vrai si un contexte cohérent est posé.
CREATE OR REPLACE FUNCTION app_contexte_present() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT (app_acteur_type() = 'utilisateur' AND app_utilisateur_id() <> '' AND app_role() <> '')
        OR app_acteur_type() IN ('service', 'systeme')
  $$;

-- Acteur interne : Windmill (service) ou tâche système. Voit tout, écrit tout.
CREATE OR REPLACE FUNCTION app_est_interne() RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT app_acteur_type() IN ('service', 'systeme') $$;

CREATE OR REPLACE FUNCTION app_est_administrateur() RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT app_acteur_type() = 'utilisateur' AND app_role() = 'administrateur' $$;

CREATE OR REPLACE FUNCTION app_est_direction() RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT app_acteur_type() = 'utilisateur' AND app_role() = 'direction' $$;

-- Vrai si l'acteur a accès à l'entité donnée (par id).
CREATE OR REPLACE FUNCTION app_entite_autorisee(p_entite_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_contexte_present() AND (
      app_est_interne()
      OR EXISTS (SELECT 1 FROM entite e WHERE e.id = p_entite_id AND e.code::text = ANY (app_entites()))
    )
  $$;

-- Vrai si l'utilisateur courant partage au moins une entité avec l'utilisateur donné.
-- SECURITY DEFINER : la fonction lit `utilisateur` avec les droits du
-- propriétaire pour ne pas déclencher récursivement la politique de la table.
CREATE OR REPLACE FUNCTION app_partage_entite_avec(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1
      FROM utilisateur u
      JOIN role_entite re ON re.role_id = u.role_id
      JOIN entite e ON e.id = re.entite_id
      WHERE u.id = p_utilisateur_id AND e.code::text = ANY (app_entites())
    )
  $$;

-- ---------------------------------------------------------------------------
-- Référentiels : lisibles par tout acteur authentifié, modifiables par
-- l'administrateur et les acteurs internes.
-- ---------------------------------------------------------------------------

ALTER TABLE "entite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY entite_lecture ON "entite" FOR SELECT USING (app_contexte_present());
CREATE POLICY entite_ecriture ON "entite" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

ALTER TABLE "role" ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_lecture ON "role" FOR SELECT USING (app_contexte_present());
CREATE POLICY role_ecriture ON "role" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

ALTER TABLE "role_entite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_entite_lecture ON "role_entite" FOR SELECT USING (app_contexte_present());
CREATE POLICY role_entite_ecriture ON "role_entite" FOR ALL
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());

-- ---------------------------------------------------------------------------
-- Utilisateurs : soi-même, ses collègues d'entité ; tout pour direction,
-- administrateur et acteurs internes. Écriture : administrateur, interne,
-- et soi-même (champs limités par l'application).
-- ---------------------------------------------------------------------------

ALTER TABLE "utilisateur" ENABLE ROW LEVEL SECURITY;
CREATE POLICY utilisateur_lecture ON "utilisateur" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_est_direction()
    OR id = app_utilisateur_id()
    OR app_partage_entite_avec(id)
  )
);
CREATE POLICY utilisateur_insertion ON "utilisateur" FOR INSERT
  WITH CHECK (app_est_interne() OR app_est_administrateur());
CREATE POLICY utilisateur_modification ON "utilisateur" FOR UPDATE
  USING (app_est_interne() OR app_est_administrateur() OR id = app_utilisateur_id())
  WITH CHECK (app_est_interne() OR app_est_administrateur() OR id = app_utilisateur_id());
CREATE POLICY utilisateur_suppression ON "utilisateur" FOR DELETE
  USING (app_est_interne() OR app_est_administrateur());

-- ---------------------------------------------------------------------------
-- Clients : fiche unique du groupe, visible par tous les rôles opérationnels
-- (pas l'administrateur, rôle technique). Suppression : direction et interne.
-- ---------------------------------------------------------------------------

ALTER TABLE "client" ENABLE ROW LEVEL SECURITY;
CREATE POLICY client_lecture ON "client" FOR SELECT USING (
  app_contexte_present() AND NOT app_est_administrateur()
);
CREATE POLICY client_insertion ON "client" FOR INSERT WITH CHECK (
  app_contexte_present() AND NOT app_est_administrateur()
);
CREATE POLICY client_modification ON "client" FOR UPDATE
  USING (app_contexte_present() AND NOT app_est_administrateur())
  WITH CHECK (app_contexte_present() AND NOT app_est_administrateur());
CREATE POLICY client_suppression ON "client" FOR DELETE
  USING (app_est_interne() OR app_est_direction());

-- ---------------------------------------------------------------------------
-- Affectations : cloisonnées par entité. On ne voit et ne modifie que les
-- lignes des entités de son rôle.
-- ---------------------------------------------------------------------------

ALTER TABLE "affectation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY affectation_lecture ON "affectation" FOR SELECT
  USING (app_entite_autorisee(entite_id));
CREATE POLICY affectation_ecriture ON "affectation" FOR ALL
  USING (app_entite_autorisee(entite_id))
  WITH CHECK (app_entite_autorisee(entite_id));

-- ---------------------------------------------------------------------------
-- Journal d'audit : ajout par tout acteur authentifié ; lecture par la
-- direction, l'administrateur, les acteurs internes, et chacun pour ses
-- propres entrées. Jamais de modification ni de suppression (grants).
-- ---------------------------------------------------------------------------

ALTER TABLE "journal_audit" ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_lecture ON "journal_audit" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_est_direction()
    OR utilisateur_id = app_utilisateur_id()
  )
);
CREATE POLICY journal_insertion ON "journal_audit" FOR INSERT WITH CHECK (app_contexte_present());
