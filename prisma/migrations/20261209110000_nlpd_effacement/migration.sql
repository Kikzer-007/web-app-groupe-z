-- Phase 1, étape 8 : effacement nLPD (administrateur détenant nlpd.effacer).
--
-- 1. Pseudonymisation du journal d'audit d'un client : le rôle applicatif ne
--    peut ni modifier ni supprimer le journal (GRANT SELECT, INSERT seulement).
--    Cette fonction SECURITY DEFINER remplace `avant` / `apres` par leur
--    empreinte SHA-256, pour les seules lignes du client, après avoir vérifié
--    la permission du contexte. L'événement (qui, quand, quelle action, quelle
--    ressource) reste intact : seule la donnée personnelle disparaît.
CREATE OR REPLACE FUNCTION app_pseudonymiser_journal_client(p_client_id text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_lignes integer;
BEGIN
  IF NOT app_a_permission('nlpd.effacer') THEN
    RAISE EXCEPTION 'pseudonymisation du journal refusée : permission nlpd.effacer requise'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE journal_audit
     SET avant = CASE WHEN avant IS NULL OR avant ? 'empreinte' THEN avant
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(avant::text, 'UTF8')), 'hex')) END,
         apres = CASE WHEN apres IS NULL OR apres ? 'empreinte' THEN apres
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(apres::text, 'UTF8')), 'hex')) END
   WHERE client_id = p_client_id
     AND ((avant IS NOT NULL AND NOT avant ? 'empreinte') OR (apres IS NOT NULL AND NOT apres ? 'empreinte'));
  GET DIAGNOSTICS v_lignes = ROW_COUNT;
  RETURN v_lignes;
END
$$;
REVOKE EXECUTE ON FUNCTION app_pseudonymiser_journal_client(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_pseudonymiser_journal_client(text) TO groupez_app;

-- 2. L'effacement partiel crée une tâche d'échéance pour l'administrateur
--    (purge des documents conservés) : l'insertion est permise à nlpd.effacer.
DROP POLICY tache_ecriture ON "tache";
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
    app_a_permission('nlpd.effacer')
    OR (app_a_permission('tache.gerer') AND (entite_id IS NULL OR app_entite_autorisee(entite_id) OR app_est_interne()))
  );

-- 3. Affectations : lisibles et supprimables par l'acteur nLPD (export complet,
--    effacement), comme les autres données du client.
DROP POLICY affectation_lecture ON "affectation";
CREATE POLICY affectation_lecture ON "affectation" FOR SELECT
  USING (app_entite_autorisee(entite_id) OR app_est_nlpd());
DROP POLICY affectation_ecriture ON "affectation";
CREATE POLICY affectation_ecriture ON "affectation" FOR ALL
  USING (app_entite_autorisee(entite_id) OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_entite_autorisee(entite_id));
