-- FMS lot 1, étape 1.4 : affectations dérivées de l'équipe du mandat
-- (docs/plans/fms-lot-1.md § 4.3, D3, L1-3).
--
-- Tant qu'un client a un mandat non terminé dans une entité, ses affectations
-- dans cette entité sont celles de l'équipe du mandat :
--   responsable → conseiller_principal, gestionnaire → gestionnaire,
--   collaborateur et contrôleur → conseiller.
-- Tout ce qui lit `affectation` (périmètre clients_attribues, filtre
-- « conseiller », destinataires des règles, potentiel) suit sans changement.
-- Un mandat terminé laisse les dernières affectations en place (lecture du
-- dossier d'un ancien client) ; un nouveau mandat les recalcule.

-- 1. Synchronisation ---------------------------------------------------------

CREATE FUNCTION app_role_affectation_mandat(p_role "RoleMembreMandat") RETURNS "RoleAffectation"
  LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE p_role
      WHEN 'responsable' THEN 'conseiller_principal'
      WHEN 'gestionnaire' THEN 'gestionnaire'
      ELSE 'conseiller'
    END::"RoleAffectation"
  $$;

-- SECURITY DEFINER : la dérivation n'est pas une saisie de l'utilisateur ;
-- celui qui change l'équipe (contrôlé par RLS sur mandat_membre) n'a pas à
-- pouvoir écrire lui-même chaque affectation.
CREATE FUNCTION app_synchroniser_affectations_mandat(p_mandat_id text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mandat record;
  v_precedent text := current_setting('app.affectation_derivee', true);
BEGIN
  SELECT id, client_id, entite_id, statut INTO v_mandat FROM mandat WHERE id = p_mandat_id;
  IF NOT FOUND OR v_mandat.statut = 'termine' THEN
    RETURN;
  END IF;
  PERFORM set_config('app.affectation_derivee', 'on', true);
  DELETE FROM affectation a
  WHERE a.client_id = v_mandat.client_id AND a.entite_id = v_mandat.entite_id
    AND NOT EXISTS (SELECT 1 FROM mandat_membre m
                    WHERE m.mandat_id = v_mandat.id AND m.utilisateur_id = a.utilisateur_id);
  INSERT INTO affectation (id, utilisateur_id, client_id, entite_id, role)
  SELECT gen_random_uuid()::text, m.utilisateur_id, v_mandat.client_id, v_mandat.entite_id,
         app_role_affectation_mandat(m.role)
  FROM mandat_membre m WHERE m.mandat_id = v_mandat.id
  ON CONFLICT (utilisateur_id, client_id, entite_id)
    DO UPDATE SET role = EXCLUDED.role WHERE affectation.role IS DISTINCT FROM EXCLUDED.role;
  PERFORM set_config('app.affectation_derivee', coalesce(v_precedent, ''), true);
END;
$$;

CREATE FUNCTION app_mandat_membre_affectations() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM app_synchroniser_affectations_mandat(OLD.mandat_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.mandat_id <> OLD.mandat_id) THEN
    PERFORM app_synchroniser_affectations_mandat(NEW.mandat_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER mandat_membre_affectations
  AFTER INSERT OR UPDATE OR DELETE ON "mandat_membre"
  FOR EACH ROW EXECUTE FUNCTION app_mandat_membre_affectations();

-- 2. Saisie manuelle refusée quand le mandat est la source -------------------

CREATE FUNCTION app_affectations_suivent_mandat(p_client_id text, p_entite_id text)
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM mandat d WHERE d.client_id = p_client_id
                     AND d.entite_id = p_entite_id AND d.statut <> 'termine')
  $$;

-- La synchronisation, les acteurs internes (seed, intégrations) et
-- l'effacement nLPD passent ; une saisie d'utilisateur est refusée.
CREATE FUNCTION app_affectation_garde() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.affectation_derivee', true) = 'on'
     OR app_est_interne() OR app_a_permission('nlpd.effacer') THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF (TG_OP <> 'INSERT' AND app_affectations_suivent_mandat(OLD.client_id, OLD.entite_id))
     OR (TG_OP <> 'DELETE' AND app_affectations_suivent_mandat(NEW.client_id, NEW.entite_id)) THEN
    RAISE EXCEPTION 'Les affectations de ce client suivent l''équipe de son mandat.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

CREATE TRIGGER affectation_garde
  BEFORE INSERT OR UPDATE OR DELETE ON "affectation"
  FOR EACH ROW EXECUTE FUNCTION app_affectation_garde();

-- 3. Mandats existants ----------------------------------------------------------

SELECT app_synchroniser_affectations_mandat(id) FROM mandat WHERE statut <> 'termine';
