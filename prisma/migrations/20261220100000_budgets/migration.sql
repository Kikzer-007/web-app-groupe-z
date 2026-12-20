-- CreateTable
CREATE TABLE "budget_mandat" (
    "id" TEXT NOT NULL,
    "mandat_id" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "prestation_id" TEXT,
    "minutes" INTEGER,
    "montant" DECIMAL(12,2),
    "tarif_horaire" DECIMAL(8,2),
    "remarque" TEXT,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_mandat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "budget_mandat_mandat_id_annee_idx" ON "budget_mandat"("mandat_id", "annee");

-- CreateIndex
CREATE INDEX "budget_mandat_annee_idx" ON "budget_mandat"("annee");

-- AddForeignKey
ALTER TABLE "budget_mandat" ADD CONSTRAINT "budget_mandat_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_mandat" ADD CONSTRAINT "budget_mandat_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_mandat" ADD CONSTRAINT "budget_mandat_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- =============================================================================
-- FMS lot 3, étape 3.0 : module Finances internes et budgets des mandats
-- (docs/plans/fms-lot-3.md § 4 et § 5.2 ; L3-3, L3-4).
-- =============================================================================

-- 1. Module et permissions ---------------------------------------------------------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('finances', 'Finances internes', 'Budgets, honoraires et rentabilité des mandats', 27, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('budget.gerer', 'finances', 'modifier', 'Tenir les budgets de tous les mandats (entités du périmètre)', false, true, false),
  ('rentabilite.consulter', 'finances', 'consulter', 'Voir budgets, coût interne et marge de tous les mandats', true, true, false),
  ('finances.exporter', 'finances', 'exporter', 'Exporter les budgets, honoraires et la rentabilité (CSV, Excel)', true, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('direction', 'budget.gerer'), ('direction', 'rentabilite.consulter'), ('direction', 'finances.exporter')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Contraintes ------------------------------------------------------------------------

ALTER TABLE "budget_mandat"
  ADD CONSTRAINT budget_mandat_annee CHECK (annee BETWEEN 2000 AND 2100),
  ADD CONSTRAINT budget_mandat_minutes CHECK (minutes IS NULL OR (minutes >= 0 AND minutes % 15 = 0)),
  ADD CONSTRAINT budget_mandat_montant CHECK (montant IS NULL OR montant >= 0),
  ADD CONSTRAINT budget_mandat_tarif CHECK (tarif_horaire IS NULL OR tarif_horaire > 0),
  ADD CONSTRAINT budget_mandat_contenu CHECK (minutes IS NOT NULL OR montant IS NOT NULL);

-- Une ligne par mandat, année et prestation (une seule ligne « tout le mandat »).
CREATE UNIQUE INDEX budget_mandat_ligne ON "budget_mandat" (mandat_id, annee, prestation_id) NULLS NOT DISTINCT;

-- 3. Qui tient le budget ---------------------------------------------------------------

-- Tenir le budget d'un mandat : `budget.gerer` dans le périmètre des mandats,
-- ou le responsable du mandat ; jamais un mandat terminé, ni module fermé.
CREATE FUNCTION app_peut_gerer_budget(p_mandat_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne() OR (app_module_ouvert('finances') AND EXISTS (
      SELECT 1 FROM mandat d
      WHERE d.id = p_mandat_id AND d.statut <> 'termine' AND app_entite_autorisee(d.entite_id)
        AND (
          (app_a_permission('budget.gerer')
           AND app_mandat_dans_perimetre(d.id, d.entite_id, d.statut::text, d.cree_par_id))
          OR app_responsable_du_mandat(d.id)
        )
    ))
  $$;

-- La prestation d'une ligne doit être une prestation du mandat ; l'auteur est
-- posé par la base.
CREATE FUNCTION app_budget_mandat_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.prestation_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.prestation_id IS DISTINCT FROM OLD.prestation_id)
     AND NOT EXISTS (SELECT 1 FROM mandat_prestation mp
                     WHERE mp.mandat_id = NEW.mandat_id AND mp.prestation_id = NEW.prestation_id) THEN
    RAISE EXCEPTION 'Cette prestation ne fait pas partie du mandat.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.mandat_id <> OLD.mandat_id THEN
    RAISE EXCEPTION 'Une ligne de budget reste à son mandat.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT app_est_interne() THEN
    NEW.modifie_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER budget_mandat_controle BEFORE INSERT OR UPDATE ON "budget_mandat"
  FOR EACH ROW EXECUTE FUNCTION app_budget_mandat_controle();

-- 4. Visibilité ---------------------------------------------------------------------------

-- Le budget se lit par le responsable du mandat et par qui tient ou contrôle
-- les finances (budget.gerer, rentabilite.consulter), sur les mandats qu'il
-- voit (sous-requête soumise à la politique de lecture du mandat). Les autres
-- membres de l'équipe ne voient pas les montants (§ 4).
ALTER TABLE "budget_mandat" ENABLE ROW LEVEL SECURITY;
CREATE POLICY budget_mandat_lecture ON "budget_mandat" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR app_responsable_du_mandat(mandat_id)
    OR ((app_a_permission('budget.gerer') OR app_a_permission('rentabilite.consulter'))
        AND EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id))
  )
);
CREATE POLICY budget_mandat_module_actif ON "budget_mandat" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('finances'));
CREATE POLICY budget_mandat_ecriture ON "budget_mandat" FOR ALL
  USING (app_a_permission('nlpd.effacer') OR app_peut_gerer_budget(mandat_id))
  WITH CHECK (app_a_permission('nlpd.effacer') OR app_peut_gerer_budget(mandat_id));

-- 5. Journal -------------------------------------------------------------------------------

-- Le journal d'un client est lisible au-delà du responsable (historique de la
-- fiche) : montant, tarif et remarque y sont masqués ; il garde qui a changé
-- quelle ligne, et quand.
CREATE TRIGGER audit_budget_mandat AFTER INSERT OR UPDATE OR DELETE ON "budget_mandat"
  FOR EACH ROW EXECUTE FUNCTION audit_modification('montant', 'tarif_horaire', 'remarque');
