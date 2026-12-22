-- FMS lot 5, étape 5.5 : indicateurs commerciaux, tuiles Qualité et
-- Commercial du Cockpit. Fonctions de lecture seule, SECURITY DEFINER, qui
-- vérifient elles-mêmes la permission et la portée (entités autorisées).

-- 1. Permission -----------------------------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('crm.consulter', 'pipeline', 'consulter', 'Voir les indicateurs commerciaux des entités du périmètre', true, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'crm.consulter'
FROM "role" r
WHERE r."code" = 'direction'
ON CONFLICT DO NOTHING;

-- 2. Probabilité d'une étape (réglage de l'entité, sinon défaut) ---------------

CREATE FUNCTION app_probabilite_etape(p_entite_id text, p_statut "OpportuniteStatut") RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT coalesce(
      (SELECT e.probabilite FROM etape_pipeline e
        WHERE e.entite_id = p_entite_id AND e.statut = p_statut),
      CASE p_statut
        WHEN 'detectee' THEN 10 WHEN 'proposee' THEN 30 WHEN 'offre_en_cours' THEN 60
        WHEN 'signee' THEN 100 ELSE 0 END)
  $$;

-- 3. Cockpit : qualité, demandes, commercial (état du jour) --------------------
-- Même portée que app_indicateurs_cockpit : la direction (`cockpit.consulter`)
-- ses entités ; un responsable d'équipe les personnes de ses équipes, et
-- seulement les contrôles en attente et les demandes en retard.

CREATE FUNCTION app_indicateurs_cockpit_lot5(
  p_entites text[],
  p_utilisateurs text[],
  p_aujourdhui date
)
RETURNS TABLE (code text, valeur numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_direction boolean;
  v_entites text[];
  v_equipe boolean := p_utilisateurs IS NOT NULL AND cardinality(p_utilisateurs) > 0;
BEGIN
  IF NOT (app_est_interne() OR (app_contexte_present() AND app_module_ouvert('cockpit'))) THEN
    RETURN;
  END IF;
  v_direction := app_est_interne() OR app_a_permission('cockpit.consulter');
  IF v_direction THEN
    SELECT coalesce(array_agg(e.id), '{}') INTO v_entites
    FROM entite e
    WHERE app_entite_autorisee(e.id)
      AND (p_entites IS NULL OR cardinality(p_entites) = 0 OR e.id = ANY (p_entites));
  ELSE
    IF NOT v_equipe OR EXISTS (
      SELECT 1 FROM unnest(p_utilisateurs) u(id)
      WHERE NOT (u.id = app_utilisateur_id() OR app_responsable_de(u.id))
    ) THEN
      RETURN;
    END IF;
  END IF;

  IF app_est_interne() OR app_module_ouvert('qualite') THEN
    RETURN QUERY
      SELECT 'controles_en_attente', count(*)::numeric
      FROM tache t
      WHERE t.controle_requis AND t.controle_demande_le IS NOT NULL
        AND t.statut NOT IN ('terminee', 'annulee')
        AND (CASE WHEN v_equipe THEN t.responsable_id = ANY (p_utilisateurs)
                  ELSE t.entite_id = ANY (v_entites) END);
    IF v_direction AND NOT v_equipe THEN
      RETURN QUERY
        SELECT 'anomalies_ouvertes', count(*)::numeric
        FROM anomalie a JOIN controle c ON c.id = a.controle_id
        WHERE a.statut = 'ouverte' AND c.entite_id = ANY (v_entites);
    END IF;
  END IF;

  IF app_est_interne() OR app_module_ouvert('demandes') THEN
    RETURN QUERY
      SELECT 'demandes_en_retard', count(*)::numeric
      FROM demande_client d
      WHERE d.echeance < p_aujourdhui AND d.statut NOT IN ('repondue', 'classee')
        AND (CASE WHEN v_equipe THEN d.responsable_id = ANY (p_utilisateurs)
                  ELSE d.entite_id = ANY (v_entites) END);
  END IF;

  IF v_direction AND NOT v_equipe THEN
    IF app_est_interne() OR app_module_ouvert('pipeline') THEN
      RETURN QUERY
        SELECT 'pipeline_pondere',
               coalesce(round(sum(o.montant_estime * app_probabilite_etape(o.entite_id, o.statut)) / 100, 2), 0)
        FROM opportunite o
        WHERE o.statut IN ('detectee', 'proposee', 'offre_en_cours')
          AND o.entite_id = ANY (v_entites);
    END IF;
    IF app_est_interne() OR app_module_ouvert('prospects') THEN
      RETURN QUERY
        SELECT 'offres_attente', count(*)::numeric
        FROM offre f WHERE f.statut = 'envoyee' AND f.entite_id = ANY (v_entites);
      RETURN QUERY
        SELECT 'offres_attente_montant', coalesce(sum(f.montant_total), 0)
        FROM offre f WHERE f.statut = 'envoyee' AND f.entite_id = ANY (v_entites);
      RETURN QUERY
        SELECT 'offres_a_relancer', count(*)::numeric
        FROM offre f
        WHERE f.statut = 'envoyee' AND f.relance_le <= p_aujourdhui
          AND f.entite_id = ANY (v_entites);
    END IF;
  END IF;
END;
$$;

-- 4. Indicateurs commerciaux (`crm.consulter`) -----------------------------------
-- Une ligne par indicateur et par détail (origine, motif, étape) : nombre et
-- montant. La période est incluse (bornes en dates). Le pipeline est l'état
-- du jour.

CREATE FUNCTION app_indicateurs_commerciaux(p_entites text[], p_du date, p_au date)
RETURNS TABLE (code text, cle text, nombre numeric, montant numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entites text[];
  v_debut timestamptz := p_du::timestamptz;
  v_fin timestamptz := (p_au + 1)::timestamptz;
BEGIN
  IF NOT (app_est_interne()
          OR (app_contexte_present() AND app_module_ouvert('pipeline')
              AND app_a_permission('crm.consulter'))) THEN
    RETURN;
  END IF;
  SELECT coalesce(array_agg(e.id), '{}') INTO v_entites
  FROM entite e
  WHERE app_entite_autorisee(e.id)
    AND (p_entites IS NULL OR cardinality(p_entites) = 0 OR e.id = ANY (p_entites));

  -- Nouveaux prospects par origine, et ceux d'entre eux convertis depuis.
  RETURN QUERY
    SELECT 'prospects_nouveaux', coalesce(op.libelle, 'Sans origine'), count(*)::numeric, NULL::numeric
    FROM prospect p LEFT JOIN origine_prospect op ON op.id = p.origine_id
    WHERE p.entite_id = ANY (v_entites) AND p.created_at >= v_debut AND p.created_at < v_fin
    GROUP BY 2;
  RETURN QUERY
    SELECT 'prospects_convertis', NULL::text, count(*)::numeric, NULL::numeric
    FROM prospect p
    WHERE p.entite_id = ANY (v_entites) AND p.created_at >= v_debut AND p.created_at < v_fin
      AND p.statut = 'converti';

  -- Offres envoyées, acceptées, refusées dans la période.
  RETURN QUERY
    SELECT 'offres_envoyees', NULL::text, count(*)::numeric, coalesce(sum(f.montant_total), 0)
    FROM offre f
    WHERE f.entite_id = ANY (v_entites) AND f.envoyee_le >= p_du AND f.envoyee_le <= p_au;
  RETURN QUERY
    SELECT 'offres_acceptees', NULL::text, count(*)::numeric, coalesce(sum(f.montant_total), 0)
    FROM offre f
    WHERE f.entite_id = ANY (v_entites) AND f.statut = 'acceptee'
      AND f.repondu_le >= p_du AND f.repondu_le <= p_au;
  RETURN QUERY
    SELECT 'offres_refusees', NULL::text, count(*)::numeric, coalesce(sum(f.montant_total), 0)
    FROM offre f
    WHERE f.entite_id = ANY (v_entites) AND f.statut = 'refusee'
      AND f.repondu_le >= p_du AND f.repondu_le <= p_au;

  -- Signatures de la période et délai moyen (en jours) depuis la détection.
  RETURN QUERY
    SELECT 'signatures', NULL::text, count(*)::numeric, coalesce(sum(o.montant_estime), 0)
    FROM opportunite o
    WHERE o.entite_id = ANY (v_entites) AND o.statut = 'signee'
      AND o.change_statut_le >= v_debut AND o.change_statut_le < v_fin;
  RETURN QUERY
    SELECT 'delai_signature', NULL::text,
           round(avg(extract(epoch FROM o.change_statut_le - o.created_at) / 86400)::numeric, 1),
           NULL::numeric
    FROM opportunite o
    WHERE o.entite_id = ANY (v_entites) AND o.statut = 'signee'
      AND o.change_statut_le >= v_debut AND o.change_statut_le < v_fin
    HAVING count(*) > 0;

  -- Pertes de la période, par motif.
  RETURN QUERY
    SELECT 'pertes', coalesce(m.libelle, 'Sans motif'), count(*)::numeric, coalesce(sum(o.montant_estime), 0)
    FROM opportunite o LEFT JOIN motif_perte m ON m.id = o.motif_perte_id
    WHERE o.entite_id = ANY (v_entites) AND o.statut = 'perdue'
      AND o.change_statut_le >= v_debut AND o.change_statut_le < v_fin
    GROUP BY 2;

  -- Pipeline ouvert du jour, par étape : nombre, montant estimé, montant pondéré.
  RETURN QUERY
    SELECT 'pipeline', o.statut::text, count(*)::numeric, coalesce(sum(o.montant_estime), 0)
    FROM opportunite o
    WHERE o.entite_id = ANY (v_entites) AND o.statut IN ('detectee', 'proposee', 'offre_en_cours')
    GROUP BY 2;
  RETURN QUERY
    SELECT 'pipeline_pondere', NULL::text, count(*)::numeric,
           coalesce(round(sum(o.montant_estime * app_probabilite_etape(o.entite_id, o.statut)) / 100, 2), 0)
    FROM opportunite o
    WHERE o.entite_id = ANY (v_entites) AND o.statut IN ('detectee', 'proposee', 'offre_en_cours');
END;
$$;


-- 5. Correction de l'étape 5.4 : une perte se motive par le référentiel ; le
-- texte n'est plus qu'une précision facultative.
ALTER TABLE "opportunite" DROP CONSTRAINT opportunite_perte_motivee;
ALTER TABLE "opportunite" ADD CONSTRAINT opportunite_perte_motivee
  CHECK (statut <> 'perdue' OR motif_perte_id IS NOT NULL OR motif_perte IS NOT NULL);
