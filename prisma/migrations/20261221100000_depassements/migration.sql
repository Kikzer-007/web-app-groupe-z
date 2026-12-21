

-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "alerte_budget_id" TEXT;

-- CreateTable
CREATE TABLE "seuil_budget" (
    "code" TEXT NOT NULL,
    "pourcent" INTEGER NOT NULL,
    "creer_tache" BOOLEAN NOT NULL DEFAULT true,
    "modifie_par_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seuil_budget_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "alerte_budget" (
    "id" TEXT NOT NULL,
    "mandat_id" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "seuil" TEXT NOT NULL,
    "mesure" TEXT NOT NULL,
    "part" DECIMAL(6,3) NOT NULL,
    "atteinte_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alerte_budget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alerte_budget_annee_idx" ON "alerte_budget"("annee");

-- CreateIndex
CREATE UNIQUE INDEX "alerte_budget_mandat_id_annee_seuil_key" ON "alerte_budget"("mandat_id", "annee", "seuil");

-- CreateIndex
CREATE UNIQUE INDEX "tache_alerte_budget_id_key" ON "tache"("alerte_budget_id");

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_alerte_budget_id_fkey" FOREIGN KEY ("alerte_budget_id") REFERENCES "alerte_budget"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte_budget" ADD CONSTRAINT "alerte_budget_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- =============================================================================
-- FMS lot 3, étape 3.4 : dépassements de budget
-- (docs/plans/fms-lot-3.md § 7 ; L3-5).
-- =============================================================================

-- 1. Permission ------------------------------------------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('finances.parametrer', 'finances', 'modifier', 'Régler les seuils de dépassement des budgets', false, true, false)
ON CONFLICT ("code") DO NOTHING;
INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'finances.parametrer' FROM "role" r WHERE r."code" = 'direction'
ON CONFLICT DO NOTHING;

-- 2. Seuils (L3-5 : 80 % et 100 %, avec tâche) -----------------------------------------------

ALTER TABLE "seuil_budget"
  ADD CONSTRAINT seuil_budget_code CHECK (code IN ('avertissement', 'depassement')),
  ADD CONSTRAINT seuil_budget_pourcent CHECK (pourcent BETWEEN 1 AND 500);
INSERT INTO "seuil_budget" ("code", "pourcent", "creer_tache", "updated_at") VALUES
  ('avertissement', 80, true, now()),
  ('depassement', 100, true, now())
ON CONFLICT ("code") DO NOTHING;

-- L'avertissement reste sous le dépassement ; l'auteur est posé par la base.
CREATE FUNCTION app_seuil_budget_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_avert int;
  v_depas int;
BEGIN
  SELECT pourcent INTO v_avert FROM seuil_budget WHERE code = 'avertissement';
  SELECT pourcent INTO v_depas FROM seuil_budget WHERE code = 'depassement';
  IF NEW.code = 'avertissement' THEN v_avert := NEW.pourcent; ELSE v_depas := NEW.pourcent; END IF;
  IF v_avert >= v_depas THEN
    RAISE EXCEPTION 'L''avertissement doit rester sous le dépassement.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT app_est_interne() THEN
    NEW.modifie_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER seuil_budget_controle BEFORE UPDATE ON "seuil_budget"
  FOR EACH ROW EXECUTE FUNCTION app_seuil_budget_controle();

ALTER TABLE "seuil_budget" ENABLE ROW LEVEL SECURITY;
CREATE POLICY seuil_budget_lecture ON "seuil_budget" FOR SELECT USING (app_contexte_present());
CREATE POLICY seuil_budget_modification ON "seuil_budget" FOR UPDATE
  USING (app_est_interne() OR (app_a_permission('finances.parametrer') AND app_module_ouvert('finances')))
  WITH CHECK (app_est_interne() OR (app_a_permission('finances.parametrer') AND app_module_ouvert('finances')));
CREATE POLICY seuil_budget_interne ON "seuil_budget" FOR ALL
  USING (app_est_interne()) WITH CHECK (app_est_interne());

CREATE TRIGGER audit_seuil_budget AFTER INSERT OR UPDATE OR DELETE ON "seuil_budget"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 3. Alertes : écrites par le cron seul, lues comme les budgets ------------------------------

-- Une tâche créée par le cron porte son alerte comme origine.
ALTER TABLE "tache" DROP CONSTRAINT tache_origine_connue;
ALTER TABLE "tache" ADD CONSTRAINT tache_origine_connue CHECK (
  cree_par_id IS NOT NULL OR declenchement_id IS NOT NULL OR relance_id IS NOT NULL
  OR processus_id IS NOT NULL OR alerte_budget_id IS NOT NULL
);

ALTER TABLE "alerte_budget"
  ADD CONSTRAINT alerte_budget_seuil CHECK (seuil IN ('avertissement', 'depassement')),
  ADD CONSTRAINT alerte_budget_mesure CHECK (mesure IN ('heures', 'montant')),
  ADD CONSTRAINT alerte_budget_annee CHECK (annee BETWEEN 2000 AND 2100);

ALTER TABLE "alerte_budget" ENABLE ROW LEVEL SECURITY;
CREATE POLICY alerte_budget_lecture ON "alerte_budget" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR app_responsable_du_mandat(mandat_id)
    OR ((app_a_permission('budget.gerer') OR app_a_permission('rentabilite.consulter'))
        AND EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id))
  )
);
CREATE POLICY alerte_budget_module_actif ON "alerte_budget" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('finances') OR app_est_interne() OR app_est_nlpd());
CREATE POLICY alerte_budget_ecriture ON "alerte_budget" FOR ALL
  USING (app_est_interne() OR app_est_nlpd()) WITH CHECK (app_est_interne());

CREATE TRIGGER audit_alerte_budget AFTER INSERT OR UPDATE OR DELETE ON "alerte_budget"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 4. Le calcul de rentabilité sert aussi au cron (contexte système), coût compris. -----------

CREATE OR REPLACE FUNCTION app_rentabilite_mandats(p_mandats text[], p_du date, p_au date)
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
           (app_est_interne() OR (app_a_permission('rentabilite.consulter')
            AND app_entite_autorisee(d.entite_id)
            AND app_mandat_dans_perimetre(d.id, d.entite_id, d.statut::text, d.cree_par_id))) AS complet
    FROM mandat d
    WHERE d.id = ANY (p_mandats)
      AND app_contexte_present()
      AND app_module_ouvert('finances')
      AND (
        app_est_interne()
        OR app_responsable_du_mandat(d.id)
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
