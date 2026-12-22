-- FMS lot 5, étape 5.6 : corrections relevées par la recette.

-- 1. Un contrôle validé vaut pour le travail contrôlé (plan § 5.1) --------------------------
-- Rouvrir la tâche, changer son responsable, son titre ou sa description
-- périme les contrôles déjà faits : il en faut un nouveau pour terminer.
ALTER TABLE "tache" ADD COLUMN "controle_perime_le" TIMESTAMP(3);

CREATE OR REPLACE FUNCTION app_tache_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_dernier "ResultatControle";
  v_le timestamp(3);
BEGIN
  IF TG_OP = 'INSERT' AND NEW.etape_id IS NOT NULL AND NOT NEW.controle_requis THEN
    SELECT e.controle_requis, e.checklist_id INTO NEW.controle_requis, NEW.checklist_id
    FROM modele_etape e WHERE e.id = NEW.etape_id;
    NEW.controle_requis := coalesce(NEW.controle_requis, false);
  END IF;
  IF TG_OP = 'UPDATE' AND NOT app_est_interne() AND NOT app_a_permission('nlpd.effacer')
     AND (NEW.controle_requis IS DISTINCT FROM OLD.controle_requis
          OR NEW.checklist_id IS DISTINCT FROM OLD.checklist_id)
     AND NOT (
       (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite'))
       OR (NEW.mandat_id IS NOT NULL AND app_peut_attribuer_mandat(NEW.mandat_id)
           AND NEW.responsable_id <> app_utilisateur_id())
     ) THEN
    RAISE EXCEPTION 'Seul le responsable du mandat, s''il ne fait pas la tâche, ou la direction change le contrôle requis.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT NEW.controle_requis THEN
    NEW.checklist_id := NULL;
    NEW.controle_demande_le := NULL;
  END IF;
  -- La base seule tient la date de péremption.
  IF TG_OP = 'INSERT' THEN
    NEW.controle_perime_le := NULL;
  ELSIF (OLD.statut = 'terminee' AND NEW.statut <> 'terminee')
     OR NEW.responsable_id IS DISTINCT FROM OLD.responsable_id
     OR NEW.titre IS DISTINCT FROM OLD.titre
     OR NEW.description IS DISTINCT FROM OLD.description THEN
    NEW.controle_perime_le := now();
  ELSE
    NEW.controle_perime_le := OLD.controle_perime_le;
  END IF;
  -- Module Qualité fermé : plus de contrôle possible, donc plus de blocage.
  IF NEW.statut = 'terminee' AND NEW.controle_requis AND app_module_ouvert('qualite')
     AND (TG_OP = 'INSERT' OR OLD.statut <> 'terminee') THEN
    SELECT c.resultat, c.created_at INTO v_dernier, v_le FROM controle c
    WHERE c.tache_id = NEW.id ORDER BY c.created_at DESC, c.id DESC LIMIT 1;
    IF v_dernier IS DISTINCT FROM 'valide'
       OR (NEW.controle_perime_le IS NOT NULL AND v_le <= NEW.controle_perime_le) THEN
      RAISE EXCEPTION 'Cette tâche demande un contrôle validé avant d''être terminée.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER tache_controle ON "tache";
CREATE TRIGGER tache_controle BEFORE INSERT OR UPDATE ON "tache"
  FOR EACH ROW EXECUTE FUNCTION app_tache_controle();

-- 2. Un contrôle validé clôt la demande -----------------------------------------------------
-- Sinon la tâche, validée mais pas encore terminée, restait « en attente de
-- contrôle » (page Qualité, Cockpit, accueil).
CREATE FUNCTION app_controle_clot_demande() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE tache SET controle_demande_le = NULL
  WHERE id = NEW.tache_id AND controle_demande_le IS NOT NULL;
  RETURN NULL;
END;
$$;
CREATE TRIGGER controle_clot_demande AFTER INSERT ON "controle"
  FOR EACH ROW WHEN (NEW.resultat = 'valide' AND NEW.tache_id IS NOT NULL)
  EXECUTE FUNCTION app_controle_clot_demande();

UPDATE tache t SET controle_demande_le = NULL
WHERE t.controle_demande_le IS NOT NULL
  AND (SELECT c.resultat FROM controle c WHERE c.tache_id = t.id
       ORDER BY c.created_at DESC, c.id DESC LIMIT 1) = 'valide';

-- 3. Contrôleurs possibles (plan § 6) -------------------------------------------------------
-- Mêmes règles que app_peut_controler, pour les autres : contrôleur ou
-- responsable du mandat, ou niveau « Peut contrôler » ; jamais le responsable
-- de la tâche, ni qui y a saisi des heures. La direction, qui peut toujours
-- contrôler, n'est pas listée. Seulement pour une tâche que l'appelant voit.
CREATE FUNCTION app_controleurs_possibles(p_tache_id text)
  RETURNS TABLE (utilisateur_id text, role_mandat text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT u.id,
           (SELECT m.role::text FROM mandat_membre m
            WHERE m.mandat_id = t.mandat_id AND m.utilisateur_id = u.id
              AND m.role IN ('controleur', 'responsable')
            ORDER BY (m.role = 'controleur') DESC LIMIT 1)
    FROM tache t
    LEFT JOIN modele_etape e ON e.id = t.etape_id
    JOIN utilisateur u ON u.actif AND u.id <> t.responsable_id
    WHERE t.id = p_tache_id
      AND app_contexte_present() AND NOT app_est_interne() AND app_module_ouvert('qualite')
      AND (t.responsable_id = app_utilisateur_id() OR t.cree_par_id = app_utilisateur_id()
           OR (t.client_id IS NOT NULL AND app_ligne_entite_visible(t.entite_id)
               AND app_client_dans_perimetre(t.client_id)))
      AND t.controle_requis AND t.statut NOT IN ('terminee', 'annulee')
      AND NOT EXISTS (SELECT 1 FROM saisie_temps s WHERE s.tache_id = t.id AND s.utilisateur_id = u.id)
      AND (
        EXISTS (SELECT 1 FROM mandat_membre m
                WHERE m.mandat_id = t.mandat_id AND m.utilisateur_id = u.id
                  AND m.role IN ('controleur', 'responsable'))
        OR EXISTS (
          SELECT 1 FROM competence c
          JOIN collaborateur k ON k.id = c.collaborateur_id
          JOIN niveau_competence n ON n.id = c.niveau_id
          WHERE k.utilisateur_id = u.id AND k.statut = 'actif' AND n.rang >= 4
            AND (c.prestation_id = e.prestation_id
              OR (e.prestation_id IS NULL AND EXISTS (
                SELECT 1 FROM mandat_prestation mp
                WHERE mp.mandat_id = t.mandat_id AND mp.prestation_id = c.prestation_id
                  AND mp.realise_par = 'nous'))))
      )
    ORDER BY 2 NULLS LAST, u.nom, u.prenom
  $$;
