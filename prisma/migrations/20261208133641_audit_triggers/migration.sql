-- Journal d'audit automatique des modifications.
--
-- Un trigger AFTER INSERT/UPDATE/DELETE sur chaque table métier écrit une
-- ligne dans journal_audit avec l'état avant/après et le contexte d'accès
-- (app.* posé par src/lib/db). Impossible à oublier, atomique avec la
-- modification, et valable même pour du SQL direct.
--
-- Les lectures de fiche (non détectables par trigger) et les événements de
-- session (connexion, refus) sont écrits par l'application via src/lib/audit.
--
-- SECURITY DEFINER : la fonction insère dans journal_audit avec les droits du
-- propriétaire, indépendamment des politiques RLS de l'appelant.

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

  -- Identifiant de la ligne : colonne id, sinon clé composite (role_entite).
  v_ressource_id := coalesce(
    v_apres ->> 'id', v_avant ->> 'id',
    concat_ws(':', coalesce(v_apres ->> 'role_id', v_avant ->> 'role_id'),
                   coalesce(v_apres ->> 'entite_id', v_avant ->> 'entite_id'))
  );

  -- Client et entité concernés, si la ligne existe encore (clés étrangères).
  v_client_id := coalesce(v_apres ->> 'client_id', v_avant ->> 'client_id',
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

-- Le rôle applicatif ne doit pas pouvoir appeler la fonction directement.
REVOKE EXECUTE ON FUNCTION audit_modification() FROM PUBLIC;

-- Un trigger par table métier. journal_audit lui-même n'est jamais audité.
CREATE TRIGGER audit_entite      AFTER INSERT OR UPDATE OR DELETE ON "entite"      FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_role        AFTER INSERT OR UPDATE OR DELETE ON "role"        FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_role_entite AFTER INSERT OR UPDATE OR DELETE ON "role_entite" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_utilisateur AFTER INSERT OR UPDATE OR DELETE ON "utilisateur" FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_client      AFTER INSERT OR UPDATE OR DELETE ON "client"      FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_affectation AFTER INSERT OR UPDATE OR DELETE ON "affectation" FOR EACH ROW EXECUTE FUNCTION audit_modification();
