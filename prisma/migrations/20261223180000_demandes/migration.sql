-- CreateEnum
CREATE TYPE "CanalDemande" AS ENUM ('email', 'telephone', 'guichet', 'courrier', 'portail');

-- CreateEnum
CREATE TYPE "StatutDemande" AS ENUM ('nouvelle', 'en_cours', 'attente_client', 'repondue', 'classee');

-- CreateTable
CREATE TABLE "categorie_demande" (
    "id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "delai_jours" INTEGER NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categorie_demande_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demande_client" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "mandat_id" TEXT,
    "categorie_id" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "detail" TEXT,
    "canal" "CanalDemande" NOT NULL,
    "recue_le" DATE NOT NULL DEFAULT CURRENT_DATE,
    "responsable_id" TEXT NOT NULL,
    "priorite" "Priorite" NOT NULL DEFAULT 'normale',
    "echeance" DATE NOT NULL,
    "statut" "StatutDemande" NOT NULL DEFAULT 'nouvelle',
    "repondu_le" TIMESTAMP(3),
    "reponse" TEXT,
    "tache_id" TEXT,
    "cree_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demande_client_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categorie_demande_entite_id_libelle_key" ON "categorie_demande"("entite_id", "libelle");

-- CreateIndex
CREATE UNIQUE INDEX "demande_client_tache_id_key" ON "demande_client"("tache_id");

-- CreateIndex
CREATE INDEX "demande_client_responsable_id_statut_echeance_idx" ON "demande_client"("responsable_id", "statut", "echeance");

-- CreateIndex
CREATE INDEX "demande_client_client_id_recue_le_idx" ON "demande_client"("client_id", "recue_le");

-- CreateIndex
CREATE INDEX "demande_client_mandat_id_idx" ON "demande_client"("mandat_id");

-- CreateIndex
CREATE INDEX "demande_client_entite_id_statut_echeance_idx" ON "demande_client"("entite_id", "statut", "echeance");

-- AddForeignKey
ALTER TABLE "categorie_demande" ADD CONSTRAINT "categorie_demande_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_categorie_id_fkey" FOREIGN KEY ("categorie_id") REFERENCES "categorie_demande"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demande_client" ADD CONSTRAINT "demande_client_tache_id_fkey" FOREIGN KEY ("tache_id") REFERENCES "tache"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =====================================================================
-- FMS lot 5, étape 5.2 : demandes clients (plan § 5.2, L5-4). Un suivi à
-- part, pour tout le groupe ; le travail qu'une demande déclenche reste une
-- tâche, liée.
-- =====================================================================

-- 1. Module et permissions ----------------------------------------------------------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('demandes', 'Demandes clients', 'Demandes des clients, échéances de réponse, tâches liées', 23, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('demande.saisir', 'demandes', 'creer', 'Saisir et suivre les demandes de ses clients', false, true, false),
  ('demande.consulter_tout', 'demandes', 'consulter', 'Voir toutes les demandes de ses entités', false, true, false),
  ('demande.parametrer', 'demandes', 'modifier', 'Tenir les catégories de demandes et leurs délais', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('courtier', 'demande.saisir'), ('fiduciaire', 'demande.saisir'),
  ('informaticien', 'demande.saisir'), ('back_office', 'demande.saisir'),
  ('direction', 'demande.saisir'), ('direction', 'demande.consulter_tout'),
  ('direction', 'demande.parametrer')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Catégories ---------------------------------------------------------------------------

ALTER TABLE "categorie_demande"
  ADD CONSTRAINT categorie_demande_libelle CHECK (char_length(btrim(libelle)) BETWEEN 1 AND 120),
  ADD CONSTRAINT categorie_demande_delai CHECK (delai_jours BETWEEN 0 AND 120),
  ADD CONSTRAINT categorie_demande_ordre CHECK (ordre BETWEEN 0 AND 999);
CREATE TRIGGER categorie_demande_controle BEFORE INSERT OR UPDATE ON "categorie_demande"
  FOR EACH ROW EXECUTE FUNCTION app_checklist_controle();

ALTER TABLE "categorie_demande" ENABLE ROW LEVEL SECURITY;
CREATE POLICY categorie_demande_lecture ON "categorie_demande" FOR SELECT
  USING (app_est_interne() OR app_contexte_present());
CREATE POLICY categorie_demande_module_actif ON "categorie_demande" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_a_permission('nlpd.effacer') OR app_module_ouvert('demandes'));
CREATE POLICY categorie_demande_ecriture ON "categorie_demande" FOR ALL
  USING (app_est_interne() OR (app_a_permission('demande.parametrer') AND app_module_ouvert('demandes')
                               AND app_entite_autorisee(entite_id)))
  WITH CHECK (app_est_interne() OR (app_a_permission('demande.parametrer') AND app_module_ouvert('demandes')
                                    AND app_entite_autorisee(entite_id)));
CREATE TRIGGER audit_categorie_demande AFTER INSERT OR UPDATE OR DELETE ON "categorie_demande"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- Catégories de départ (exemples), pour chaque entité.
INSERT INTO "categorie_demande" (id, entite_id, libelle, delai_jours, ordre, updated_at)
SELECT gen_random_uuid()::text, e.id, v.libelle, v.delai, v.ordre, now()
FROM entite e
CROSS JOIN (VALUES
  ('Pièce à fournir', 5, 1),
  ('Question', 3, 2),
  ('Attestation', 5, 3),
  ('Changement d''adresse ou de données', 2, 4),
  ('Autre', 5, 99)
) AS v(libelle, delai, ordre)
ON CONFLICT DO NOTHING;

-- 3. Demandes -----------------------------------------------------------------------------

ALTER TABLE "demande_client"
  ADD CONSTRAINT demande_client_objet CHECK (char_length(btrim(objet)) BETWEEN 1 AND 200),
  ADD CONSTRAINT demande_client_detail CHECK (detail IS NULL OR char_length(detail) <= 4000),
  ADD CONSTRAINT demande_client_reponse CHECK (reponse IS NULL OR char_length(reponse) <= 4000),
  ADD CONSTRAINT demande_client_repondu CHECK ((statut = 'repondue') = (repondu_le IS NOT NULL)),
  ADD CONSTRAINT demande_client_echeance CHECK (echeance >= recue_le);

-- Contrôles : entité de la catégorie, client fixe, auteur, date de réponse, tâche du même client.
CREATE FUNCTION app_demande_client() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c categorie_demande%ROWTYPE;
BEGIN
  NEW.objet := btrim(NEW.objet);
  NEW.detail := nullif(btrim(coalesce(NEW.detail, '')), '');
  NEW.reponse := nullif(btrim(coalesce(NEW.reponse, '')), '');
  IF TG_OP = 'UPDATE' AND NEW.client_id IS DISTINCT FROM OLD.client_id THEN
    RAISE EXCEPTION 'Le client d''une demande ne change pas.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.categorie_id IS DISTINCT FROM OLD.categorie_id THEN
    SELECT * INTO c FROM categorie_demande WHERE id = NEW.categorie_id;
    IF NOT FOUND OR NOT c.actif THEN
      RAISE EXCEPTION 'Choisissez une catégorie active.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.entite_id := c.entite_id;
  END IF;
  IF TG_OP = 'INSERT' AND NOT app_est_interne() THEN
    NEW.cree_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM utilisateur u WHERE u.id = NEW.responsable_id AND u.actif) THEN
    RAISE EXCEPTION 'Le responsable doit être un collaborateur actif.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.statut = 'repondue' THEN
    NEW.repondu_le := coalesce(NEW.repondu_le, now());
  ELSE
    NEW.repondu_le := NULL;
  END IF;
  IF NEW.tache_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.tache_id IS DISTINCT FROM OLD.tache_id)
     AND NOT EXISTS (SELECT 1 FROM tache t WHERE t.id = NEW.tache_id AND t.client_id = NEW.client_id) THEN
    RAISE EXCEPTION 'La tâche liée doit concerner le même client.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER demande_client_controle BEFORE INSERT OR UPDATE ON "demande_client"
  FOR EACH ROW EXECUTE FUNCTION app_demande_client();
-- Le mandat ouvert du client dans l'entité, comme pour les tâches.
CREATE TRIGGER demande_client_rattachement BEFORE INSERT OR UPDATE OF mandat_id, client_id, entite_id
  ON "demande_client" FOR EACH ROW EXECUTE FUNCTION app_rattachement_mandat();

-- Lecture : le responsable et l'auteur ; dans ses entités, qui a
-- demande.consulter_tout, ou qui voit le client et saisit des demandes.
CREATE FUNCTION app_demande_visible(p_client_id text, p_entite_id text, p_responsable_id text,
                                    p_cree_par_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT app_contexte_present() AND (
    p_responsable_id = app_utilisateur_id()
    OR p_cree_par_id = app_utilisateur_id()
    OR (app_entite_autorisee(p_entite_id) AND (
          app_a_permission('demande.consulter_tout')
          OR (app_a_permission('demande.saisir') AND app_peut_lire_client()
              AND app_client_dans_perimetre(p_client_id))))
  )
$$;

ALTER TABLE "demande_client" ENABLE ROW LEVEL SECURITY;
CREATE POLICY demande_client_lecture ON "demande_client" FOR SELECT USING (
  app_est_interne() OR app_a_permission('nlpd.effacer')
  OR app_demande_visible(client_id, entite_id, responsable_id, cree_par_id)
);
CREATE POLICY demande_client_module_actif ON "demande_client" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_a_permission('nlpd.effacer') OR app_module_ouvert('demandes'));
CREATE POLICY demande_client_insertion ON "demande_client" FOR INSERT WITH CHECK (
  app_est_interne() OR (
    app_module_ouvert('demandes') AND app_a_permission('demande.saisir')
    AND app_entite_autorisee(entite_id) AND app_peut_lire_client()
    AND app_client_dans_perimetre(client_id))
);
CREATE POLICY demande_client_modification ON "demande_client" FOR UPDATE
  USING (app_est_interne() OR (app_module_ouvert('demandes') AND app_a_permission('demande.saisir')
                               AND app_demande_visible(client_id, entite_id, responsable_id, cree_par_id)))
  WITH CHECK (app_est_interne() OR (app_module_ouvert('demandes') AND app_a_permission('demande.saisir')));
CREATE POLICY demande_client_effacement ON "demande_client" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));
CREATE TRIGGER audit_demande_client AFTER INSERT OR UPDATE OR DELETE ON "demande_client"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
