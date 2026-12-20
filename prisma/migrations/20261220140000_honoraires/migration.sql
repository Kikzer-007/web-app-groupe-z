-- CreateEnum
CREATE TYPE "StatutHonoraire" AS ENUM ('facture', 'encaisse', 'annule');

-- CreateEnum
CREATE TYPE "SourceHonoraire" AS ENUM ('saisie', 'import');

-- CreateTable
CREATE TABLE "honoraire" (
    "id" TEXT NOT NULL,
    "mandat_id" TEXT,
    "entite_id" TEXT NOT NULL,
    "prestation_id" TEXT,
    "date_facture" DATE NOT NULL,
    "periode_du" DATE,
    "periode_au" DATE,
    "montant" DECIMAL(12,2) NOT NULL,
    "statut" "StatutHonoraire" NOT NULL DEFAULT 'facture',
    "numero_facture" TEXT,
    "source" "SourceHonoraire" NOT NULL DEFAULT 'saisie',
    "cle_import" TEXT,
    "remarque" TEXT,
    "client_efface" BOOLEAN NOT NULL DEFAULT false,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "honoraire_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "honoraire_cle_import_key" ON "honoraire"("cle_import");

-- CreateIndex
CREATE INDEX "honoraire_mandat_id_date_facture_idx" ON "honoraire"("mandat_id", "date_facture");

-- CreateIndex
CREATE INDEX "honoraire_date_facture_idx" ON "honoraire"("date_facture");

-- CreateIndex
CREATE INDEX "honoraire_entite_id_date_facture_idx" ON "honoraire"("entite_id", "date_facture");

-- AddForeignKey
ALTER TABLE "honoraire" ADD CONSTRAINT "honoraire_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "honoraire" ADD CONSTRAINT "honoraire_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "honoraire" ADD CONSTRAINT "honoraire_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "honoraire" ADD CONSTRAINT "honoraire_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- =============================================================================
-- FMS lot 3, étape 3.1 : honoraires facturés
-- (docs/plans/fms-lot-3.md § 4, § 5.3 et § 9 ; L3-2, L3-7).
-- =============================================================================

-- 1. Permission -----------------------------------------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('honoraire.saisir', 'finances', 'creer', 'Saisir, corriger et annuler les honoraires facturés (mandats du périmètre)', true, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES ('direction', 'honoraire.saisir'), ('back_office', 'honoraire.saisir')) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Contraintes ----------------------------------------------------------------------------

ALTER TABLE "honoraire"
  ADD CONSTRAINT honoraire_montant CHECK (montant <> 0),
  ADD CONSTRAINT honoraire_periode CHECK (periode_du IS NULL OR periode_au IS NULL OR periode_au >= periode_du),
  ADD CONSTRAINT honoraire_rattache CHECK (mandat_id IS NOT NULL OR client_efface),
  ADD CONSTRAINT honoraire_numero CHECK (numero_facture IS NULL OR length(numero_facture) BETWEEN 1 AND 60);

-- Un numéro de facture n'existe qu'une fois par entité.
CREATE UNIQUE INDEX honoraire_numero_facture ON "honoraire" (entite_id, numero_facture)
  WHERE numero_facture IS NOT NULL;

-- 3. Cohérence --------------------------------------------------------------------------------

-- L'entité vient du mandat ; la prestation est une prestation du mandat ; une
-- ligne reste à son mandat (sauf détachement nLPD) ; l'auteur est posé ici.
CREATE FUNCTION app_honoraire_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Détachement nLPD (client effacé) : mandat, numéro et remarque retirés.
  IF TG_OP = 'UPDATE' AND NEW.client_efface AND NOT OLD.client_efface THEN
    NEW.mandat_id := NULL;
    NEW.numero_facture := NULL;
    NEW.remarque := NULL;
    NEW.cle_import := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.client_efface THEN
    IF app_est_interne() OR app_est_nlpd() THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Un honoraire d''un client effacé ne se modifie plus.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.mandat_id IS DISTINCT FROM OLD.mandat_id THEN
    RAISE EXCEPTION 'Un honoraire reste à son mandat.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.mandat_id IS NOT NULL THEN
    SELECT entite_id INTO NEW.entite_id FROM mandat WHERE id = NEW.mandat_id;
  END IF;
  IF NEW.prestation_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.prestation_id IS DISTINCT FROM OLD.prestation_id)
     AND NOT EXISTS (SELECT 1 FROM mandat_prestation mp
                     WHERE mp.mandat_id = NEW.mandat_id AND mp.prestation_id = NEW.prestation_id) THEN
    RAISE EXCEPTION 'Cette prestation ne fait pas partie du mandat.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT app_est_interne() THEN
    NEW.modifie_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER honoraire_controle BEFORE INSERT OR UPDATE ON "honoraire"
  FOR EACH ROW EXECUTE FUNCTION app_honoraire_controle();

-- 4. Visibilité ---------------------------------------------------------------------------------

-- Lus par le responsable du mandat, et par qui saisit ou contrôle les
-- honoraires sur les mandats qu'il voit (sous-requête soumise à la RLS du
-- mandat). Détachés d'un client effacé : la direction seule, pour les
-- statistiques. Jamais supprimés (on les annule), sauf en interne.
ALTER TABLE "honoraire" ENABLE ROW LEVEL SECURITY;
CREATE POLICY honoraire_lecture ON "honoraire" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR (mandat_id IS NOT NULL AND (
          app_responsable_du_mandat(mandat_id)
          OR ((app_a_permission('honoraire.saisir') OR app_a_permission('rentabilite.consulter'))
              AND EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id))))
    OR (mandat_id IS NULL AND app_a_permission('rentabilite.consulter') AND app_entite_autorisee(entite_id))
  )
);
-- Module fermé : lecture fermée, sauf pour l'effacement nLPD, qui doit
-- détacher les honoraires avant d'effacer les mandats.
CREATE POLICY honoraire_module_actif ON "honoraire" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('finances') OR app_est_nlpd());
CREATE POLICY honoraire_creation ON "honoraire" FOR INSERT WITH CHECK (
  app_est_interne() OR (
    app_a_permission('honoraire.saisir') AND app_module_ouvert('finances')
    AND mandat_id IS NOT NULL AND app_entite_autorisee(entite_id)
    AND EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id)
  )
);
CREATE POLICY honoraire_modification ON "honoraire" FOR UPDATE
  USING (
    app_est_interne() OR app_est_nlpd() OR app_a_permission('nlpd.effacer') OR (
      app_a_permission('honoraire.saisir') AND app_module_ouvert('finances')
      AND mandat_id IS NOT NULL AND EXISTS (SELECT 1 FROM mandat d WHERE d.id = mandat_id)
    )
  )
  WITH CHECK (
    app_est_interne() OR app_est_nlpd() OR app_a_permission('nlpd.effacer') OR (
      app_a_permission('honoraire.saisir') AND app_entite_autorisee(entite_id)
    )
  );
CREATE POLICY honoraire_suppression ON "honoraire" FOR DELETE USING (app_est_interne());

-- 5. Journal (montant et remarque masqués, comme les budgets) ------------------------------------

CREATE TRIGGER audit_honoraire AFTER INSERT OR UPDATE OR DELETE ON "honoraire"
  FOR EACH ROW EXECUTE FUNCTION audit_modification('montant', 'remarque');
