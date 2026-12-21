-- =============================================================================
-- FMS lot 3, étape 3.3 : rentabilité des mandats
-- (docs/plans/fms-lot-3.md § 5.4 ; L3-3, L3-6).
-- =============================================================================

-- Index utile au calcul : heures d'un mandat par date.
CREATE INDEX IF NOT EXISTS saisie_temps_mandat_date ON "saisie_temps" (mandat_id, date);

-- Calcul par mandat, sur une période (bornes incluses) :
--   - heures validées (L3-6) et, à part, soumises (en attente de validation) ;
--   - valeur du temps : heures validées × tarif retenu (ligne de budget de
--     l'année pour la prestation, sinon ligne « tout le mandat », sinon tarif
--     de la prestation) ; heures sans tarif comptées, jamais valorisées à zéro
--     en silence ;
--   - coût interne : heures validées × coût horaire complet du collaborateur
--     à la date ; heures sans coût comptées ; NULL sans rentabilite.consulter
--     (L3-3 : direction seule) ;
--   - honoraires facturés de la période (hors annulés).
-- SECURITY DEFINER pour lire coûts et heures de toute l'équipe, mais la
-- fonction décide elle-même : une ligne n'est rendue qu'au responsable du
-- mandat, ou avec rentabilite.consulter dans les entités autorisées et le
-- périmètre des mandats ; jamais de coût par personne ; module fermé : rien.
CREATE FUNCTION app_rentabilite_mandats(p_mandats text[], p_du date, p_au date)
RETURNS TABLE (
  mandat_id text,
  minutes_validees bigint,
  minutes_soumises bigint,
  valeur_temps numeric,
  minutes_sans_tarif bigint,
  cout_interne numeric,
  minutes_sans_cout bigint,
  honoraires numeric
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH autorises AS (
    SELECT d.id,
           (app_a_permission('rentabilite.consulter')
            AND app_entite_autorisee(d.entite_id)
            AND app_mandat_dans_perimetre(d.id, d.entite_id, d.statut::text, d.cree_par_id)) AS complet
    FROM mandat d
    WHERE d.id = ANY (p_mandats)
      AND app_contexte_present()
      AND app_module_ouvert('finances')
      AND (
        app_responsable_du_mandat(d.id)
        OR (app_a_permission('rentabilite.consulter')
            AND app_entite_autorisee(d.entite_id)
            AND app_mandat_dans_perimetre(d.id, d.entite_id, d.statut::text, d.cree_par_id))
      )
  ),
  heures AS (
    SELECT s.mandat_id,
           s.statut,
           s.minutes,
           coalesce(
             (SELECT b.tarif_horaire FROM budget_mandat b
               WHERE b.mandat_id = s.mandat_id AND b.annee = extract(year FROM s.date)::int
                 AND b.prestation_id = s.prestation_id),
             (SELECT b.tarif_horaire FROM budget_mandat b
               WHERE b.mandat_id = s.mandat_id AND b.annee = extract(year FROM s.date)::int
                 AND b.prestation_id IS NULL),
             p.tarif_horaire_vente
           ) AS tarif,
           (SELECT c.valeur FROM cout_horaire c
              JOIN collaborateur k ON k.id = c.collaborateur_id
             WHERE k.utilisateur_id = s.utilisateur_id
               AND c.valable_du <= s.date AND (c.valable_au IS NULL OR c.valable_au >= s.date)
             ORDER BY c.valable_du DESC LIMIT 1) AS cout
    FROM saisie_temps s
    LEFT JOIN prestation p ON p.id = s.prestation_id
    WHERE s.mandat_id IN (SELECT id FROM autorises)
      AND s.date BETWEEN p_du AND p_au
      AND s.statut IN ('valide', 'soumis')
  ),
  agreges AS (
    SELECT h.mandat_id,
           sum(h.minutes) FILTER (WHERE h.statut = 'valide') AS mv,
           sum(h.minutes) FILTER (WHERE h.statut = 'soumis') AS ms,
           sum(h.minutes * h.tarif / 60.0) FILTER (WHERE h.statut = 'valide' AND h.tarif IS NOT NULL) AS valeur,
           sum(h.minutes) FILTER (WHERE h.statut = 'valide' AND h.tarif IS NULL) AS sans_tarif,
           sum(h.minutes * h.cout / 60.0) FILTER (WHERE h.statut = 'valide' AND h.cout IS NOT NULL) AS cout,
           sum(h.minutes) FILTER (WHERE h.statut = 'valide' AND h.cout IS NULL) AS sans_cout
    FROM heures h
    GROUP BY h.mandat_id
  ),
  factures AS (
    SELECT f.mandat_id, sum(f.montant) AS total
    FROM honoraire f
    WHERE f.mandat_id IN (SELECT id FROM autorises)
      AND f.statut <> 'annule' AND f.date_facture BETWEEN p_du AND p_au
    GROUP BY f.mandat_id
  )
  SELECT a.id,
         coalesce(g.mv, 0),
         coalesce(g.ms, 0),
         round(coalesce(g.valeur, 0), 2),
         coalesce(g.sans_tarif, 0),
         CASE WHEN a.complet THEN round(coalesce(g.cout, 0), 2) END,
         CASE WHEN a.complet THEN coalesce(g.sans_cout, 0) END,
         coalesce(f.total, 0)
  FROM autorises a
  LEFT JOIN agreges g ON g.mandat_id = a.id
  LEFT JOIN factures f ON f.mandat_id = a.id
$$;
