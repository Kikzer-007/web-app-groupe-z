-- FMS lot 4, étape 4.2 : indicateurs du Cockpit (docs/plans/fms-lot-4.md § 5.2).
-- Des totaux seulement, jamais une ligne : la fonction lit en propriétaire et
-- décide elle-même de ce que l'appelant peut voir.
--
-- Deux portées :
--   * direction (`cockpit.consulter`, ou contexte interne) : les entités
--     demandées parmi celles autorisées (toutes si p_entites est vide),
--     restreintes aux personnes p_utilisateurs si elles sont données (filtre
--     d'équipe). Finances (avec `rentabilite.consulter`), opérations,
--     capacité, portefeuille et actions ;
--   * responsable d'équipe (L4-3) : p_utilisateurs = les membres de son
--     équipe, tous sous sa responsabilité (ou lui-même). Opérations et
--     capacité seulement.
-- Module Cockpit fermé ou appelant sans droit : aucune ligne.
--
-- Les indicateurs « période » (finances, capacité, tâches terminées) portent
-- sur [p_du, p_au] ; les autres sont l'état du jour (p_aujourdhui).

CREATE FUNCTION app_indicateurs_cockpit(
  p_entites text[],
  p_utilisateurs text[],
  p_du date,
  p_au date,
  p_aujourdhui date
)
RETURNS TABLE (code text, valeur numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_direction boolean;
  v_finances boolean;
  v_entites text[];
  v_tout boolean;
  v_personnes text[];
  v_annee int := extract(year FROM p_au)::int;
  v_mandats text[];
BEGIN
  IF NOT (app_est_interne() OR (app_contexte_present() AND app_module_ouvert('cockpit'))) THEN
    RETURN;
  END IF;
  v_direction := app_est_interne() OR app_a_permission('cockpit.consulter');
  IF v_direction THEN
    v_tout := p_entites IS NULL OR cardinality(p_entites) = 0;
    SELECT coalesce(array_agg(e.id), '{}') INTO v_entites
    FROM entite e
    WHERE app_entite_autorisee(e.id) AND (v_tout OR e.id = ANY (p_entites));
    -- Sans entité autorisée, la portée « toutes » ne doit rien ouvrir.
    v_tout := v_tout AND cardinality(v_entites) = (SELECT count(*) FROM entite);
    v_finances := app_est_interne() OR app_a_permission('rentabilite.consulter');
  ELSE
    IF p_utilisateurs IS NULL OR cardinality(p_utilisateurs) = 0 OR EXISTS (
      SELECT 1 FROM unnest(p_utilisateurs) u(id)
      WHERE NOT (u.id = app_utilisateur_id() OR app_responsable_de(u.id))
    ) THEN
      RETURN;
    END IF;
    v_entites := '{}';
    v_tout := false;
    v_finances := false;
  END IF;

  -- Personnes de la portée (capacité, saisies) : celles demandées, sinon les
  -- collaborateurs actifs des entités (rôle ou rattachement individuel).
  IF p_utilisateurs IS NOT NULL AND cardinality(p_utilisateurs) > 0 THEN
    v_personnes := p_utilisateurs;
  ELSE
    SELECT coalesce(array_agg(c.utilisateur_id), '{}') INTO v_personnes
    FROM collaborateur c JOIN utilisateur u ON u.id = c.utilisateur_id AND u.actif
    WHERE c.statut <> 'sorti' AND (
      v_tout OR EXISTS (
        SELECT 1 FROM utilisateur_role ur
          JOIN role r ON r.id = ur.role_id AND r.actif
          JOIN role_entite re ON re.role_id = ur.role_id
        WHERE ur.utilisateur_id = c.utilisateur_id AND re.entite_id = ANY (v_entites)
        UNION ALL
        SELECT 1 FROM utilisateur_entite ue
        WHERE ue.utilisateur_id = c.utilisateur_id AND ue.entite_id = ANY (v_entites)
      )
    );
  END IF;

  -- Opérations : tâches de la portée. Direction sans filtre d'équipe : par
  -- entité (et les tâches sans entité si toutes les entités sont prises) ;
  -- sinon par responsable.
  RETURN QUERY
  WITH taches AS (
    SELECT t.*
    FROM tache t
    WHERE CASE
      WHEN p_utilisateurs IS NOT NULL AND cardinality(p_utilisateurs) > 0
        THEN t.responsable_id = ANY (v_personnes)
        AND (NOT v_direction OR v_tout OR t.entite_id IS NULL OR t.entite_id = ANY (v_entites))
      ELSE t.entite_id = ANY (v_entites) OR (v_tout AND t.entite_id IS NULL)
    END
  ),
  ouvertes AS (
    SELECT * FROM taches WHERE statut IN ('a_faire', 'en_cours', 'en_attente', 'attente_client')
  )
  SELECT 'taches_ouvertes', count(*)::numeric FROM ouvertes
  UNION ALL
  -- Comme les tâches (STATUTS_EN_RETARD_POSSIBLE) : ni bloquées ni en attente du client.
  SELECT 'taches_en_retard', count(*) FILTER (WHERE echeance < p_aujourdhui AND statut IN ('a_faire', 'en_cours'))::numeric FROM ouvertes
  UNION ALL
  SELECT 'taches_attente_client', count(*) FILTER (WHERE statut = 'attente_client')::numeric FROM ouvertes
  UNION ALL
  SELECT 'taches_terminees', count(*)::numeric FROM taches
  WHERE statut = 'terminee' AND terminee_le >= p_du AND terminee_le < p_au + 1
  UNION ALL
  SELECT 'processus_en_retard', count(DISTINCT o.processus_id)::numeric
  FROM ouvertes o JOIN processus p ON p.id = o.processus_id AND p.statut = 'en_cours'
  WHERE o.echeance < p_aujourdhui AND o.statut IN ('a_faire', 'en_cours');

  RETURN QUERY
  WITH echeances AS (
    SELECT e.date FROM echeance e
    WHERE e.statut IN ('a_venir', 'en_cours')
      AND CASE
        WHEN p_utilisateurs IS NOT NULL AND cardinality(p_utilisateurs) > 0
          THEN e.responsable_id = ANY (v_personnes)
          AND (NOT v_direction OR e.entite_id = ANY (v_entites))
        ELSE e.entite_id = ANY (v_entites)
      END
  )
  SELECT 'echeances_30_jours',
         count(*) FILTER (WHERE date BETWEEN p_aujourdhui AND p_aujourdhui + 30)::numeric
  FROM echeances
  UNION ALL
  SELECT 'echeances_depassees', count(*) FILTER (WHERE date < p_aujourdhui)::numeric FROM echeances;

  -- Heures à valider : semaines soumises (une par personne et par semaine).
  RETURN QUERY
  WITH soumises AS (
    SELECT s.utilisateur_id, date_trunc('week', s.date) AS semaine, min(s.soumis_le) AS soumis_le
    FROM saisie_temps s
    WHERE s.statut = 'soumis'
      AND CASE
        WHEN p_utilisateurs IS NOT NULL AND cardinality(p_utilisateurs) > 0
          THEN s.utilisateur_id = ANY (v_personnes)
        ELSE s.entite_id = ANY (v_entites)
      END
    GROUP BY 1, 2
  )
  SELECT 'semaines_a_valider', count(*)::numeric FROM soumises
  UNION ALL
  SELECT 'semaines_a_valider_7_jours',
         count(*) FILTER (WHERE soumis_le < p_aujourdhui - 7)::numeric FROM soumises;

  -- Capacité de la période (app_capacite décide qui est visible).
  RETURN QUERY
  WITH c AS (
    SELECT * FROM app_capacite(v_personnes, p_du, p_au)
  )
  SELECT 'capacite_minutes', coalesce(sum(capacite_minutes), 0)::numeric FROM c
  UNION ALL
  SELECT 'clients_valides', coalesce(sum(clients_valides), 0)::numeric FROM c
  UNION ALL
  SELECT 'clients_autres', coalesce(sum(clients_autres), 0)::numeric FROM c
  UNION ALL
  SELECT 'interne_valides', coalesce(sum(interne_valides), 0)::numeric FROM c
  UNION ALL
  SELECT 'interne_autres', coalesce(sum(interne_autres), 0)::numeric FROM c
  UNION ALL
  SELECT 'personnes', count(DISTINCT utilisateur_id)::numeric FROM c;

  IF NOT v_direction THEN
    RETURN;
  END IF;

  -- Portefeuille et actions (état du jour).
  RETURN QUERY
  WITH m AS (
    SELECT d.* FROM mandat d WHERE d.entite_id = ANY (v_entites)
      AND (p_utilisateurs IS NULL OR cardinality(p_utilisateurs) = 0 OR EXISTS (
        SELECT 1 FROM mandat_membre mm
        WHERE mm.mandat_id = d.id AND mm.role = 'responsable' AND mm.utilisateur_id = ANY (v_personnes)
      ))
  )
  SELECT 'mandats_actifs', count(*) FILTER (WHERE statut = 'actif')::numeric FROM m
  UNION ALL
  -- Même définition que FILTRE_A_COMPLETER (src/lib/mandats/portefeuille.ts).
  SELECT 'mandats_a_completer', count(*) FILTER (WHERE statut <> 'termine' AND (
    mode_facturation IS NULL OR tva_assujetti IS NULL
    OR (tva_assujetti AND (tva_methode IS NULL OR tva_periodicite IS NULL))
    OR (logiciel_client IS NULL AND logiciel_tenue IS NULL)
    OR assurances = 'inconnu'))::numeric FROM m
  UNION ALL
  SELECT 'mandats_sans_budget', count(*) FILTER (WHERE statut <> 'termine' AND NOT EXISTS (
    SELECT 1 FROM budget_mandat b WHERE b.mandat_id = m.id AND b.annee = v_annee))::numeric FROM m
  UNION ALL
  SELECT 'mandats_sans_responsable', count(*) FILTER (WHERE statut <> 'termine' AND NOT EXISTS (
    SELECT 1 FROM mandat_membre mm WHERE mm.mandat_id = m.id AND mm.role = 'responsable'))::numeric FROM m
  UNION ALL
  SELECT 'mandats_avertissement', count(DISTINCT a.mandat_id)::numeric
  FROM alerte_budget a JOIN m ON m.id = a.mandat_id
  WHERE a.annee = v_annee AND a.seuil = 'avertissement' AND NOT EXISTS (
    SELECT 1 FROM alerte_budget b WHERE b.mandat_id = a.mandat_id AND b.annee = v_annee AND b.seuil = 'depassement')
  UNION ALL
  SELECT 'mandats_depassement', count(DISTINCT a.mandat_id)::numeric
  FROM alerte_budget a JOIN m ON m.id = a.mandat_id
  WHERE a.annee = v_annee AND a.seuil = 'depassement'
  UNION ALL
  SELECT 'depassements_tache_ouverte', count(DISTINCT a.mandat_id)::numeric
  FROM alerte_budget a JOIN m ON m.id = a.mandat_id
    JOIN tache t ON t.alerte_budget_id = a.id
  WHERE t.statut IN ('a_faire', 'en_cours', 'en_attente', 'attente_client');

  RETURN QUERY
  WITH k AS (
    SELECT c.id FROM collaborateur c JOIN utilisateur u ON u.id = c.utilisateur_id AND u.actif
    WHERE c.statut = 'actif' AND c.utilisateur_id = ANY (v_personnes)
  )
  SELECT 'collaborateurs_sans_contrat', count(*) FILTER (WHERE NOT EXISTS (
    SELECT 1 FROM collaborateur_contrat ct WHERE ct.collaborateur_id = k.id
      AND ct.date_entree <= p_aujourdhui AND (ct.date_sortie IS NULL OR ct.date_sortie >= p_aujourdhui)))::numeric
  FROM k
  UNION ALL
  SELECT 'collaborateurs_sans_cout', count(*) FILTER (WHERE NOT EXISTS (
    SELECT 1 FROM cout_horaire ch WHERE ch.collaborateur_id = k.id
      AND ch.valable_du <= p_aujourdhui AND (ch.valable_au IS NULL OR ch.valable_au >= p_aujourdhui)))::numeric
  FROM k;

  -- Mois passés (12 derniers) avec des heures et non verrouillés : tout le groupe.
  RETURN QUERY
  SELECT 'mois_non_verrouilles', count(DISTINCT to_char(s.date, 'YYYY-MM'))::numeric
  FROM saisie_temps s
  WHERE s.date < date_trunc('month', p_aujourdhui)
    AND s.date >= date_trunc('month', p_aujourdhui) - interval '12 months'
    AND NOT EXISTS (SELECT 1 FROM periode_temps pt WHERE pt.mois = to_char(s.date, 'YYYY-MM'));

  IF NOT v_finances THEN
    RETURN;
  END IF;

  -- Finances de la période (app_rentabilite_mandats, lot 3).
  SELECT coalesce(array_agg(d.id), '{}') INTO v_mandats
  FROM mandat d WHERE d.entite_id = ANY (v_entites)
    AND (p_utilisateurs IS NULL OR cardinality(p_utilisateurs) = 0 OR EXISTS (
      SELECT 1 FROM mandat_membre mm
      WHERE mm.mandat_id = d.id AND mm.role = 'responsable' AND mm.utilisateur_id = ANY (v_personnes)
    ));
  RETURN QUERY
  WITH r AS (SELECT * FROM app_rentabilite_mandats(v_mandats, p_du, p_au))
  SELECT 'honoraires', coalesce(sum(honoraires), 0) FROM r
  UNION ALL
  SELECT 'valeur_temps', coalesce(sum(valeur_temps), 0) FROM r
  UNION ALL
  SELECT 'cout_interne', coalesce(sum(cout_interne), 0) FROM r
  UNION ALL
  SELECT 'minutes_mandats_validees', coalesce(sum(minutes_validees), 0)::numeric FROM r
  UNION ALL
  SELECT 'minutes_sans_tarif', coalesce(sum(minutes_sans_tarif), 0)::numeric FROM r;
END
$$;

