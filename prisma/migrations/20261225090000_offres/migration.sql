-- Numéro d'offre O-AAAA-0001, par année (avant la table, qui l'utilise par défaut).
-- Propriétaire de la table : la fonction voit toutes les offres, malgré la RLS.
CREATE OR REPLACE FUNCTION app_prochain_numero_offre() RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_annee text := to_char(CURRENT_DATE, 'YYYY');
  v_n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('offre_numero'));
  SELECT coalesce(max(substring(numero FROM '^O-\d{4}-(\d+)$')::integer), 0) + 1 INTO v_n
    FROM offre WHERE numero LIKE 'O-' || v_annee || '-%';
  RETURN 'O-' || v_annee || '-' || lpad(v_n::text, 4, '0');
END;
$$;

-- CreateEnum
CREATE TYPE "StatutOffre" AS ENUM ('brouillon', 'envoyee', 'acceptee', 'refusee', 'expiree');

-- AlterTable
ALTER TABLE "opportunite" ADD COLUMN     "motif_perte_id" TEXT;

-- CreateTable
CREATE TABLE "etape_pipeline" (
    "id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "statut" "OpportuniteStatut" NOT NULL,
    "libelle" TEXT NOT NULL,
    "probabilite" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "etape_pipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motif_perte" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "motif_perte_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offre" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL DEFAULT app_prochain_numero_offre(),
    "opportunite_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "responsable_id" TEXT NOT NULL,
    "statut" "StatutOffre" NOT NULL DEFAULT 'brouillon',
    "date_offre" DATE NOT NULL DEFAULT CURRENT_DATE,
    "valable_jusqua" DATE NOT NULL,
    "envoyee_le" DATE,
    "relance_le" DATE,
    "repondu_le" DATE,
    "motif_refus_id" TEXT,
    "motif_refus" TEXT,
    "introduction" TEXT,
    "montant_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "mandat_id" TEXT,
    "cree_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offre_ligne" (
    "id" TEXT NOT NULL,
    "offre_id" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "prestation_id" TEXT,
    "libelle" TEXT NOT NULL,
    "quantite" DECIMAL(10,2) NOT NULL,
    "unite" "UnitePrestation" NOT NULL DEFAULT 'forfait',
    "prix_unitaire" DECIMAL(12,2) NOT NULL,
    "montant" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "remarque" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offre_ligne_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "etape_pipeline_entite_id_statut_key" ON "etape_pipeline"("entite_id", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "motif_perte_code_key" ON "motif_perte"("code");

-- CreateIndex
CREATE UNIQUE INDEX "motif_perte_libelle_key" ON "motif_perte"("libelle");

-- CreateIndex
CREATE UNIQUE INDEX "offre_numero_key" ON "offre"("numero");

-- CreateIndex
CREATE INDEX "offre_entite_id_statut_idx" ON "offre"("entite_id", "statut");

-- CreateIndex
CREATE INDEX "offre_opportunite_id_idx" ON "offre"("opportunite_id");

-- CreateIndex
CREATE INDEX "offre_responsable_id_statut_idx" ON "offre"("responsable_id", "statut");

-- CreateIndex
CREATE INDEX "offre_ligne_offre_id_ordre_idx" ON "offre_ligne"("offre_id", "ordre");

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_motif_perte_id_fkey" FOREIGN KEY ("motif_perte_id") REFERENCES "motif_perte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "etape_pipeline" ADD CONSTRAINT "etape_pipeline_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre" ADD CONSTRAINT "offre_opportunite_id_fkey" FOREIGN KEY ("opportunite_id") REFERENCES "opportunite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre" ADD CONSTRAINT "offre_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre" ADD CONSTRAINT "offre_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre" ADD CONSTRAINT "offre_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre" ADD CONSTRAINT "offre_motif_refus_id_fkey" FOREIGN KEY ("motif_refus_id") REFERENCES "motif_perte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre" ADD CONSTRAINT "offre_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre_ligne" ADD CONSTRAINT "offre_ligne_offre_id_fkey" FOREIGN KEY ("offre_id") REFERENCES "offre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offre_ligne" ADD CONSTRAINT "offre_ligne_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===========================================================================
-- FMS lot 5, étape 5.4 : offres et référentiels du pipeline (plan § 5.4, 5.5,
-- D8, D14, L5-5).
-- ===========================================================================

-- 1. Modules, permissions, rôles ---------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('offre.gerer', 'prospects', 'creer', 'Établir et suivre les offres de ses entités', false, true, false),
  ('crm.parametrer', 'pipeline', 'modifier', 'Tenir les étapes du pipeline, les origines et les motifs de perte', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'offre.gerer'
FROM "role" r
WHERE r."code" IN ('courtier', 'fiduciaire', 'informaticien', 'back_office', 'direction')
ON CONFLICT DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'crm.parametrer'
FROM "role" r
WHERE r."code" = 'direction'
ON CONFLICT DO NOTHING;

-- 2. Étapes du pipeline (libellé et probabilité par entité) ------------------

ALTER TABLE "etape_pipeline"
  ADD CONSTRAINT "etape_pipeline_libelle" CHECK (char_length("libelle") BETWEEN 1 AND 60),
  ADD CONSTRAINT "etape_pipeline_probabilite" CHECK (
    "probabilite" BETWEEN 0 AND 100
    AND ("statut" <> 'signee' OR "probabilite" = 100)
    AND ("statut" <> 'perdue' OR "probabilite" = 0));

INSERT INTO "etape_pipeline" ("id", "entite_id", "statut", "libelle", "probabilite", "updated_at")
SELECT gen_random_uuid()::text, e."id", v.statut::"OpportuniteStatut", v.libelle, v.probabilite, now()
FROM "entite" e
CROSS JOIN (VALUES ('detectee', 'Détectée', 10), ('proposee', 'Proposée', 30),
                   ('offre_en_cours', 'Offre en cours', 60), ('signee', 'Signée', 100),
                   ('perdue', 'Perdue', 0)) AS v(statut, libelle, probabilite)
ON CONFLICT ("entite_id", "statut") DO NOTHING;

ALTER TABLE "etape_pipeline" ENABLE ROW LEVEL SECURITY;
CREATE POLICY etape_pipeline_lecture ON "etape_pipeline" FOR SELECT
  USING (app_contexte_present());
CREATE POLICY etape_pipeline_module_actif ON "etape_pipeline" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('pipeline'));
CREATE POLICY etape_pipeline_ecriture ON "etape_pipeline" FOR ALL
  USING (app_est_interne() OR app_a_permission('crm.parametrer'))
  WITH CHECK (app_est_interne() OR app_a_permission('crm.parametrer'));
CREATE TRIGGER audit_etape_pipeline AFTER INSERT OR UPDATE OR DELETE ON "etape_pipeline"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 3. Motifs de perte (référentiel sans donnée personnelle) --------------------

ALTER TABLE "motif_perte"
  ADD CONSTRAINT "motif_perte_libelle" CHECK (char_length("libelle") BETWEEN 1 AND 120);

INSERT INTO "motif_perte" ("id", "code", "libelle", "ordre", "updated_at") VALUES
  (gen_random_uuid()::text, 'prix', 'Prix', 1, now()),
  (gen_random_uuid()::text, 'concurrent', 'Concurrent choisi', 2, now()),
  (gen_random_uuid()::text, 'pas_de_besoin', 'Pas de besoin', 3, now()),
  (gen_random_uuid()::text, 'sans_reponse', 'Sans réponse', 4, now()),
  (gen_random_uuid()::text, 'autre', 'Autre', 99, now())
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "motif_perte" ENABLE ROW LEVEL SECURITY;
CREATE POLICY motif_perte_lecture ON "motif_perte" FOR SELECT
  USING (app_contexte_present());
CREATE POLICY motif_perte_module_actif ON "motif_perte" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('pipeline'));
CREATE POLICY motif_perte_ecriture ON "motif_perte" FOR ALL
  USING (app_est_interne() OR app_a_permission('crm.parametrer'))
  WITH CHECK (app_est_interne() OR app_a_permission('crm.parametrer'));
CREATE TRIGGER audit_motif_perte AFTER INSERT OR UPDATE OR DELETE ON "motif_perte"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- Origines des prospects : la direction les tient désormais (`crm.parametrer`).
DROP POLICY IF EXISTS origine_prospect_ecriture ON "origine_prospect";
CREATE POLICY origine_prospect_ecriture ON "origine_prospect" FOR ALL
  USING (app_est_interne() OR app_a_permission('crm.parametrer'))
  WITH CHECK (app_est_interne() OR app_a_permission('crm.parametrer'));

-- Motif de perte d'une opportunité : seulement « perdue », et un motif actif.
CREATE OR REPLACE FUNCTION app_opportunite_motif() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut <> 'perdue' THEN
    NEW.motif_perte_id := NULL;
  ELSIF NEW.motif_perte_id IS NOT NULL
        AND (TG_OP = 'INSERT' OR NEW.motif_perte_id IS DISTINCT FROM OLD.motif_perte_id)
        AND NOT EXISTS (SELECT 1 FROM motif_perte m WHERE m.id = NEW.motif_perte_id AND m.actif) THEN
    RAISE EXCEPTION 'Choisissez un motif de perte actif.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunite_motif BEFORE INSERT OR UPDATE ON "opportunite"
  FOR EACH ROW EXECUTE FUNCTION app_opportunite_motif();

-- 4. Offres -------------------------------------------------------------------

ALTER TABLE "offre"
  ADD CONSTRAINT "offre_numero" CHECK ("numero" ~ '^O-\d{4}-\d{4,}$'),
  ADD CONSTRAINT "offre_longueurs" CHECK (
    coalesce(char_length("introduction"), 0) <= 2000 AND coalesce(char_length("motif_refus"), 0) <= 500),
  ADD CONSTRAINT "offre_validite" CHECK ("valable_jusqua" >= "date_offre"),
  ADD CONSTRAINT "offre_refus" CHECK (("statut" = 'refusee') = ("motif_refus_id" IS NOT NULL)),
  ADD CONSTRAINT "offre_mandat" CHECK ("mandat_id" IS NULL OR "statut" = 'acceptee');

ALTER TABLE "offre_ligne"
  ADD CONSTRAINT "offre_ligne_libelle" CHECK (char_length("libelle") BETWEEN 1 AND 200),
  ADD CONSTRAINT "offre_ligne_quantite" CHECK ("quantite" > 0),
  ADD CONSTRAINT "offre_ligne_prix" CHECK ("prix_unitaire" BETWEEN -1000000000 AND 1000000000),
  ADD CONSTRAINT "offre_ligne_remarque" CHECK (coalesce(char_length("remarque"), 0) <= 500);

-- Règles de l'offre : entité de l'opportunité, cycle de vie, total tenu par les lignes.
CREATE OR REPLACE FUNCTION app_offre() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o opportunite%ROWTYPE;
BEGIN
  SELECT * INTO o FROM opportunite WHERE id = NEW.opportunite_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Opportunité introuvable.';
  END IF;
  NEW.introduction := nullif(btrim(NEW.introduction), '');
  NEW.motif_refus := nullif(btrim(NEW.motif_refus), '');
  IF TG_OP = 'INSERT' THEN
    NEW.entite_id := o.entite_id;
    NEW.cree_par_id := coalesce(NEW.cree_par_id, nullif(app_utilisateur_id(), ''));
    NEW.montant_total := 0;
    IF NEW.statut <> 'brouillon' THEN
      RAISE EXCEPTION 'Une offre commence en brouillon.';
    END IF;
    IF o.statut IN ('signee', 'perdue') THEN
      RAISE EXCEPTION 'Cette opportunité est close : plus de nouvelle offre.';
    END IF;
  ELSE
    IF NEW.opportunite_id <> OLD.opportunite_id OR NEW.numero <> OLD.numero THEN
      RAISE EXCEPTION 'Une offre ne change ni d''opportunité ni de numéro.';
    END IF;
    NEW.entite_id := OLD.entite_id;
    NEW.cree_par_id := OLD.cree_par_id;
    -- Le total ne se saisit pas : seules les lignes le tiennent.
    IF pg_trigger_depth() = 1 THEN
      NEW.montant_total := OLD.montant_total;
    END IF;
    IF OLD.statut <> 'brouillon' AND NEW.statut = OLD.statut
       AND (NEW.date_offre <> OLD.date_offre OR NEW.valable_jusqua <> OLD.valable_jusqua
            OR NEW.introduction IS DISTINCT FROM OLD.introduction) THEN
      RAISE EXCEPTION 'Une offre envoyée ne se modifie plus : revenez au brouillon.';
    END IF;
    IF NEW.statut <> OLD.statut THEN
      IF NOT ((OLD.statut = 'brouillon' AND NEW.statut = 'envoyee')
           OR (OLD.statut = 'envoyee' AND NEW.statut IN ('brouillon', 'acceptee', 'refusee', 'expiree'))
           OR (OLD.statut = 'expiree' AND NEW.statut IN ('brouillon', 'acceptee', 'refusee'))) THEN
        RAISE EXCEPTION 'Passage de statut impossible pour cette offre.';
      END IF;
      IF NEW.statut = 'envoyee' THEN
        IF NOT EXISTS (SELECT 1 FROM offre_ligne l WHERE l.offre_id = NEW.id) THEN
          RAISE EXCEPTION 'Ajoutez au moins une ligne avant d''envoyer l''offre.';
        END IF;
        NEW.envoyee_le := CURRENT_DATE;
        IF NEW.relance_le IS NULL OR NEW.relance_le <= CURRENT_DATE THEN
          NEW.relance_le := CURRENT_DATE + 10;
        END IF;
      ELSIF NEW.statut = 'brouillon' THEN
        NEW.envoyee_le := NULL;
        NEW.relance_le := NULL;
      ELSIF NEW.statut IN ('acceptee', 'refusee') THEN
        NEW.repondu_le := CURRENT_DATE;
        NEW.relance_le := NULL;
      END IF;
      IF NEW.statut = 'acceptee' AND o.client_id IS NULL THEN
        RAISE EXCEPTION 'Ouvrez d''abord le client : une offre acceptée porte un client.';
      END IF;
    END IF;
  END IF;
  IF NEW.statut <> 'refusee' THEN
    NEW.motif_refus_id := NULL;
    NEW.motif_refus := NULL;
  ELSIF NEW.motif_refus_id IS NULL THEN
    RAISE EXCEPTION 'Indiquez le motif du refus.';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.responsable_id <> OLD.responsable_id)
     AND NOT EXISTS (SELECT 1 FROM utilisateur u WHERE u.id = NEW.responsable_id AND u.actif) THEN
    RAISE EXCEPTION 'Le responsable doit être un collaborateur actif.';
  END IF;
  IF NEW.statut <> 'acceptee' AND NEW.mandat_id IS NOT NULL THEN
    RAISE EXCEPTION 'Seule une offre acceptée prépare un mandat.';
  END IF;
  IF NEW.valable_jusqua < NEW.date_offre THEN
    RAISE EXCEPTION 'La validité ne peut précéder la date de l''offre.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER offre_regles BEFORE INSERT OR UPDATE ON "offre"
  FOR EACH ROW EXECUTE FUNCTION app_offre();

-- Lignes : modifiables en brouillon seulement ; montant calculé ; prestation de l'entité.
CREATE OR REPLACE FUNCTION app_offre_ligne() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_offre text := coalesce(NEW.offre_id, OLD.offre_id);
  v_statut "StatutOffre";
BEGIN
  SELECT f.statut INTO v_statut FROM offre f WHERE f.id = v_offre;
  IF pg_trigger_depth() = 1 AND v_statut IS NOT NULL AND v_statut <> 'brouillon' THEN
    RAISE EXCEPTION 'Une offre envoyée ne se modifie plus : revenez au brouillon.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.offre_id <> OLD.offre_id THEN
    RAISE EXCEPTION 'Une ligne ne change pas d''offre.';
  END IF;
  NEW.libelle := btrim(NEW.libelle);
  NEW.remarque := nullif(btrim(NEW.remarque), '');
  NEW.montant := round(NEW.quantite * NEW.prix_unitaire, 2);
  IF NEW.prestation_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM prestation p JOIN offre f ON f.entite_id = p.entite_id
       WHERE p.id = NEW.prestation_id AND f.id = NEW.offre_id) THEN
    RAISE EXCEPTION 'Choisissez une prestation de l''entité de l''offre.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER offre_ligne_regles BEFORE INSERT OR UPDATE OR DELETE ON "offre_ligne"
  FOR EACH ROW EXECUTE FUNCTION app_offre_ligne();

CREATE OR REPLACE FUNCTION app_offre_total() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_offre text := coalesce(NEW.offre_id, OLD.offre_id);
BEGIN
  UPDATE offre f
     SET montant_total = (SELECT coalesce(sum(l.montant), 0) FROM offre_ligne l WHERE l.offre_id = v_offre)
   WHERE f.id = v_offre;
  RETURN NULL;
END;
$$;
CREATE TRIGGER offre_ligne_total AFTER INSERT OR UPDATE OR DELETE ON "offre_ligne"
  FOR EACH ROW EXECUTE FUNCTION app_offre_total();

ALTER TABLE "offre" ENABLE ROW LEVEL SECURITY;
CREATE POLICY offre_lecture ON "offre" FOR SELECT
  USING (app_est_interne() OR app_est_nlpd()
         OR (app_a_permission('offre.gerer')
             AND (app_entite_autorisee(entite_id) OR responsable_id = app_utilisateur_id())
             AND EXISTS (SELECT 1 FROM opportunite o WHERE o.id = opportunite_id)));
CREATE POLICY offre_module_actif ON "offre" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('prospects'));
CREATE POLICY offre_insertion ON "offre" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_module_ouvert('prospects') AND app_a_permission('offre.gerer')
      AND app_entite_autorisee(entite_id)
      AND EXISTS (SELECT 1 FROM opportunite o WHERE o.id = opportunite_id)));
CREATE POLICY offre_modification ON "offre" FOR UPDATE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_module_ouvert('prospects') AND app_a_permission('offre.gerer')
             AND (app_entite_autorisee(entite_id) OR responsable_id = app_utilisateur_id())))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_module_ouvert('prospects') AND app_a_permission('offre.gerer')
             AND (app_entite_autorisee(entite_id) OR responsable_id = app_utilisateur_id())));
CREATE POLICY offre_effacement ON "offre" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_module_ouvert('prospects') AND app_a_permission('offre.gerer')
             AND app_entite_autorisee(entite_id) AND statut = 'brouillon'));
CREATE TRIGGER audit_offre AFTER INSERT OR UPDATE OR DELETE ON "offre"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

ALTER TABLE "offre_ligne" ENABLE ROW LEVEL SECURITY;
CREATE POLICY offre_ligne_lecture ON "offre_ligne" FOR SELECT
  USING (EXISTS (SELECT 1 FROM offre f WHERE f.id = offre_id));
CREATE POLICY offre_ligne_module_actif ON "offre_ligne" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('prospects'));
CREATE POLICY offre_ligne_insertion ON "offre_ligne" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_a_permission('offre.gerer') AND EXISTS (SELECT 1 FROM offre f WHERE f.id = offre_id)));
CREATE POLICY offre_ligne_modification ON "offre_ligne" FOR UPDATE
  USING (app_est_interne()
         OR (app_a_permission('offre.gerer') AND EXISTS (SELECT 1 FROM offre f WHERE f.id = offre_id)))
  WITH CHECK (app_est_interne()
         OR (app_a_permission('offre.gerer') AND EXISTS (SELECT 1 FROM offre f WHERE f.id = offre_id)));
CREATE POLICY offre_ligne_effacement ON "offre_ligne" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_a_permission('offre.gerer') AND EXISTS (SELECT 1 FROM offre f WHERE f.id = offre_id)));
CREATE TRIGGER audit_offre_ligne AFTER INSERT OR UPDATE OR DELETE ON "offre_ligne"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 5. Tâche quotidienne : une offre envoyée dont la validité est passée expire.
CREATE OR REPLACE FUNCTION app_expirer_offres() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF NOT app_est_interne() THEN
    RAISE EXCEPTION 'Réservé à la tâche quotidienne.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE offre SET statut = 'expiree' WHERE statut = 'envoyee' AND valable_jusqua < CURRENT_DATE;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- 6. nLPD : le journal des offres d'opportunités effacées ne garde qu'une empreinte.
CREATE OR REPLACE FUNCTION app_pseudonymiser_journal_offres(p_opportunites text[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_offres text[];
  v_lignes integer;
BEGIN
  IF NOT (app_est_interne() OR app_a_permission('nlpd.effacer')) THEN
    RAISE EXCEPTION 'Pseudonymisation du journal refusée : permission nlpd.effacer requise.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT array_agg(DISTINCT j.ressource_id) INTO v_offres FROM journal_audit j
   WHERE j.ressource = 'offre'
     AND coalesce(j.apres ->> 'opportunite_id', j.avant ->> 'opportunite_id') = ANY (coalesce(p_opportunites, '{}'));
  UPDATE journal_audit
     SET avant = CASE WHEN avant IS NULL OR avant ? 'empreinte' THEN avant
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(avant::text, 'UTF8')), 'hex')) END,
         apres = CASE WHEN apres IS NULL OR apres ? 'empreinte' THEN apres
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(apres::text, 'UTF8')), 'hex')) END
   WHERE ((ressource = 'offre' AND ressource_id = ANY (coalesce(v_offres, '{}')))
          OR (ressource = 'offre_ligne'
              AND coalesce(apres ->> 'offre_id', avant ->> 'offre_id') = ANY (coalesce(v_offres, '{}'))))
     AND ((avant IS NOT NULL AND NOT avant ? 'empreinte') OR (apres IS NOT NULL AND NOT apres ? 'empreinte'));
  GET DIAGNOSTICS v_lignes = ROW_COUNT;
  RETURN v_lignes;
END;
$$;

-- Effacement d'un prospect : ses offres aussi.
CREATE OR REPLACE FUNCTION app_effacer_prospect(p_prospect_id text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ids text[];
  v_lignes integer;
BEGIN
  IF NOT (app_est_interne() OR app_a_permission('nlpd.effacer')) THEN
    RAISE EXCEPTION 'Effacement refusé : permission nlpd.effacer requise.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT array_agg(o.id) INTO v_ids FROM opportunite o WHERE o.prospect_id = p_prospect_id;
  DELETE FROM prospect WHERE id = p_prospect_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Prospect introuvable.';
  END IF;
  UPDATE journal_audit
     SET avant = CASE WHEN avant IS NULL OR avant ? 'empreinte' THEN avant
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(avant::text, 'UTF8')), 'hex')) END,
         apres = CASE WHEN apres IS NULL OR apres ? 'empreinte' THEN apres
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(apres::text, 'UTF8')), 'hex')) END
   WHERE ((ressource = 'prospect' AND ressource_id = p_prospect_id)
          OR (ressource = 'opportunite' AND ressource_id = ANY (coalesce(v_ids, '{}'))))
     AND ((avant IS NOT NULL AND NOT avant ? 'empreinte') OR (apres IS NOT NULL AND NOT apres ? 'empreinte'));
  GET DIAGNOSTICS v_lignes = ROW_COUNT;
  -- Étape 5.4 : les offres de ses opportunités aussi.
  RETURN v_lignes + app_pseudonymiser_journal_offres(v_ids);
END;
$$;
