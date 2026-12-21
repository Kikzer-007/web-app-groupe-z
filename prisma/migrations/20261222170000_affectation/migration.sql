-- FMS lot 4, étape 4.3 : aide à l'affectation (docs/plans/fms-lot-4.md § 6, L4-6).
--
-- 1. `app_capacite_calcul` : le calcul de `app_capacite` (étape 4.0), sans
--    contrôle de visibilité, fermé à l'application (REVOKE). C'est une copie :
--    faire appeler `app_capacite` par cette fonction la rendait dix fois plus
--    lente sur une base fraîche. Un test d'intégration vérifie que les deux
--    calculs donnent les mêmes heures ; toute modification se fait dans les deux.
-- 2. `app_disponibilite` donne, pour qui consulte les compétences, les heures
--    libres de chaque personne sur une période (capacité − charge prévue) :
--    un seul nombre, arrondi à l'heure, jamais le détail ni le type d'une
--    absence. Module Cockpit fermé : rien.

CREATE FUNCTION app_capacite_calcul(p_utilisateurs text[], p_du date, p_au date)
RETURNS TABLE (
  utilisateur_id text,
  semaine date,
  capacite_minutes bigint,
  feries_minutes bigint,
  absences_minutes bigint,
  clients_valides bigint,
  clients_autres bigint,
  interne_valides bigint,
  interne_autres bigint,
  prevues_minutes bigint,
  taches_sans_prevision bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH personnes AS (
    SELECT u.id
    FROM utilisateur u
    WHERE u.id = ANY (p_utilisateurs)
  ),
  jours AS (
    SELECT d::date AS jour
    FROM generate_series(p_du, p_au, interval '1 day') d
    WHERE extract(isodow FROM d) < 6
  ),
  base AS (
    SELECT
      p.id AS utilisateur_id,
      j.jour,
      coalesce(
        (SELECT round(coalesce(ct.heures_hebdo, 42 * ct.taux_activite / 100.0) * 60 / 5)
         FROM collaborateur c JOIN collaborateur_contrat ct ON ct.collaborateur_id = c.id
         WHERE c.utilisateur_id = p.id AND ct.date_entree <= j.jour
           AND (ct.date_sortie IS NULL OR ct.date_sortie >= j.jour)
         ORDER BY ct.date_entree DESC LIMIT 1),
        0
      ) AS theorique,
      EXISTS (
        SELECT 1 FROM jour_ferie f
        WHERE f.date = j.jour AND (
          f.canton IS NULL OR f.canton IN (
            SELECT e.canton FROM entite e
            WHERE e.canton IS NOT NULL AND e.id IN (
              SELECT re.entite_id FROM utilisateur_role ur
                JOIN role r ON r.id = ur.role_id AND r.actif
                JOIN role_entite re ON re.role_id = ur.role_id
              WHERE ur.utilisateur_id = p.id
              UNION
              SELECT ue.entite_id FROM utilisateur_entite ue WHERE ue.utilisateur_id = p.id
            )
          )
        )
      ) AS ferie,
      least(100, coalesce((
        SELECT sum(a.taux) FROM collaborateur c JOIN absence a ON a.collaborateur_id = c.id
        WHERE c.utilisateur_id = p.id AND j.jour BETWEEN a.du AND a.au
      ), 0)) AS absence_taux
    FROM personnes p CROSS JOIN jours j
  ),
  capacite AS (
    SELECT
      b.utilisateur_id,
      date_trunc('week', b.jour)::date AS semaine,
      sum(CASE WHEN b.ferie THEN 0 ELSE round(b.theorique * (100 - b.absence_taux) / 100.0) END)::bigint AS capacite_minutes,
      sum(CASE WHEN b.ferie THEN b.theorique ELSE 0 END)::bigint AS feries_minutes,
      sum(CASE WHEN b.ferie THEN 0 ELSE round(b.theorique * b.absence_taux / 100.0) END)::bigint AS absences_minutes
    FROM base b
    GROUP BY 1, 2
  ),
  saisies AS (
    SELECT
      s.utilisateur_id,
      date_trunc('week', s.date)::date AS semaine,
      sum(s.minutes) FILTER (WHERE (s.client_id IS NOT NULL OR s.mandat_id IS NOT NULL OR s.client_efface) AND s.statut = 'valide') AS clients_valides,
      sum(s.minutes) FILTER (WHERE (s.client_id IS NOT NULL OR s.mandat_id IS NOT NULL OR s.client_efface) AND s.statut <> 'valide') AS clients_autres,
      sum(s.minutes) FILTER (WHERE s.client_id IS NULL AND s.mandat_id IS NULL AND NOT s.client_efface AND s.statut = 'valide') AS interne_valides,
      sum(s.minutes) FILTER (WHERE s.client_id IS NULL AND s.mandat_id IS NULL AND NOT s.client_efface AND s.statut <> 'valide') AS interne_autres
    FROM saisie_temps s
    WHERE s.utilisateur_id IN (SELECT id FROM personnes)
      AND s.date BETWEEN p_du AND p_au AND s.statut <> 'refuse'
    GROUP BY 1, 2
  ),
  prevues AS (
    SELECT
      t.responsable_id AS utilisateur_id,
      date_trunc('week', t.echeance)::date AS semaine,
      sum(t.duree_prevue_minutes) AS prevues_minutes,
      count(*) FILTER (WHERE t.duree_prevue_minutes IS NULL) AS taches_sans_prevision
    FROM tache t
    WHERE t.responsable_id IN (SELECT id FROM personnes)
      AND t.echeance BETWEEN p_du AND p_au
      AND t.statut IN ('a_faire', 'en_cours', 'en_attente', 'attente_client')
    GROUP BY 1, 2
  )
  SELECT
    c.utilisateur_id,
    c.semaine,
    c.capacite_minutes,
    c.feries_minutes,
    c.absences_minutes,
    coalesce(s.clients_valides, 0)::bigint,
    coalesce(s.clients_autres, 0)::bigint,
    coalesce(s.interne_valides, 0)::bigint,
    coalesce(s.interne_autres, 0)::bigint,
    coalesce(p.prevues_minutes, 0)::bigint,
    coalesce(p.taches_sans_prevision, 0)::bigint
  FROM capacite c
  LEFT JOIN saisies s ON s.utilisateur_id = c.utilisateur_id AND s.semaine = c.semaine
  LEFT JOIN prevues p ON p.utilisateur_id = c.utilisateur_id AND p.semaine = c.semaine
  ORDER BY c.utilisateur_id, c.semaine
$$;

REVOKE EXECUTE ON FUNCTION app_capacite_calcul(text[], date, date) FROM PUBLIC;

CREATE FUNCTION app_disponibilite(p_utilisateurs text[], p_du date, p_au date)
RETURNS TABLE (utilisateur_id text, libre_minutes bigint, avec_capacite boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.utilisateur_id,
         (round(greatest(sum(c.capacite_minutes) - sum(c.prevues_minutes), 0) / 60.0) * 60)::bigint,
         sum(c.capacite_minutes) > 0
  FROM app_capacite_calcul(
    ARRAY(
      SELECT x FROM unnest(p_utilisateurs) x
      WHERE app_est_interne() OR (
        app_contexte_present() AND app_module_ouvert('cockpit')
        AND app_a_permission('competence.consulter')
      )
    ),
    p_du, p_au
  ) c
  GROUP BY c.utilisateur_id
$$;
