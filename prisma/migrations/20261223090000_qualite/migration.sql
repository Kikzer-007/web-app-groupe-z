-- CreateEnum
CREATE TYPE "ResultatControle" AS ENUM ('valide', 'a_corriger');

-- CreateEnum
CREATE TYPE "ReponsePoint" AS ENUM ('conforme', 'non_conforme', 'sans_objet');

-- AlterTable
ALTER TABLE "modele_etape" ADD COLUMN     "checklist_id" TEXT,
ADD COLUMN     "controle_requis" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "checklist_id" TEXT,
ADD COLUMN     "controle_demande_le" TIMESTAMP(3),
ADD COLUMN     "controle_requis" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "checklist_modele" (
    "id" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "prestation_id" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_modele_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_point" (
    "id" TEXT NOT NULL,
    "checklist_id" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_point_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "controle" (
    "id" TEXT NOT NULL,
    "tache_id" TEXT,
    "mandat_id" TEXT,
    "entite_id" TEXT,
    "checklist_id" TEXT,
    "checklist_libelle" TEXT,
    "controleur_id" TEXT NOT NULL,
    "resultat" "ResultatControle" NOT NULL,
    "commentaire" TEXT,
    "client_efface" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "controle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "controle_point" (
    "id" TEXT NOT NULL,
    "controle_id" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "obligatoire" BOOLEAN NOT NULL,
    "reponse" "ReponsePoint" NOT NULL,

    CONSTRAINT "controle_point_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "checklist_modele_prestation_id_idx" ON "checklist_modele"("prestation_id");

-- CreateIndex
CREATE INDEX "checklist_point_checklist_id_ordre_idx" ON "checklist_point"("checklist_id", "ordre");

-- CreateIndex
CREATE INDEX "controle_tache_id_created_at_idx" ON "controle"("tache_id", "created_at");

-- CreateIndex
CREATE INDEX "controle_mandat_id_idx" ON "controle"("mandat_id");

-- CreateIndex
CREATE INDEX "controle_controleur_id_idx" ON "controle"("controleur_id");

-- CreateIndex
CREATE INDEX "controle_point_controle_id_ordre_idx" ON "controle_point"("controle_id", "ordre");

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklist_modele"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modele_etape" ADD CONSTRAINT "modele_etape_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklist_modele"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_modele" ADD CONSTRAINT "checklist_modele_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_point" ADD CONSTRAINT "checklist_point_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklist_modele"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_tache_id_fkey" FOREIGN KEY ("tache_id") REFERENCES "tache"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklist_modele"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_controleur_id_fkey" FOREIGN KEY ("controleur_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle_point" ADD CONSTRAINT "controle_point_controle_id_fkey" FOREIGN KEY ("controle_id") REFERENCES "controle"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- =============================================================================
-- FMS lot 5, étape 5.0 : module Qualité, listes de contrôle, contrôle à quatre
-- yeux (docs/plans/fms-lot-5.md § 3, § 4, § 5.1 ; L5-1, L5-2).
-- =============================================================================

-- 1. Module et permissions ---------------------------------------------------------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('qualite', 'Qualité', 'Listes de contrôle, contrôles à quatre yeux, anomalies', 22, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('qualite.consulter', 'qualite', 'consulter', 'Voir et faire les contrôles de toutes les tâches du périmètre', false, true, false),
  ('qualite.parametrer', 'qualite', 'modifier', 'Tenir les listes de contrôle et marquer une tâche « contrôle requis »', false, true, false),
  ('qualite.exporter', 'qualite', 'exporter', 'Exporter les contrôles (CSV, Excel)', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('direction', 'qualite.consulter'), ('direction', 'qualite.parametrer'),
  ('direction', 'qualite.exporter')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Listes de contrôle ---------------------------------------------------------------------

ALTER TABLE "checklist_modele"
  ADD CONSTRAINT checklist_modele_libelle CHECK (length(btrim(libelle)) BETWEEN 1 AND 120);
ALTER TABLE "checklist_point"
  ADD CONSTRAINT checklist_point_libelle CHECK (length(btrim(libelle)) BETWEEN 1 AND 300),
  ADD CONSTRAINT checklist_point_ordre CHECK (ordre BETWEEN 0 AND 999);

CREATE FUNCTION app_checklist_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.libelle := btrim(NEW.libelle);
  IF NOT app_est_interne() THEN
    NEW.modifie_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER checklist_modele_controle BEFORE INSERT OR UPDATE ON "checklist_modele"
  FOR EACH ROW EXECUTE FUNCTION app_checklist_controle();

-- Lecture : tout utilisateur connecté, module ouvert ; écriture : qualite.parametrer.
ALTER TABLE "checklist_modele" ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_modele_lecture ON "checklist_modele" FOR SELECT
  USING (app_est_interne() OR app_contexte_present());
CREATE POLICY checklist_modele_module_actif ON "checklist_modele" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_module_ouvert('qualite'));
CREATE POLICY checklist_modele_ecriture ON "checklist_modele" FOR ALL
  USING (app_est_interne() OR (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite')))
  WITH CHECK (app_est_interne() OR (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite')));

ALTER TABLE "checklist_point" ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_point_lecture ON "checklist_point" FOR SELECT
  USING (app_est_interne() OR app_contexte_present());
CREATE POLICY checklist_point_module_actif ON "checklist_point" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_module_ouvert('qualite'));
CREATE POLICY checklist_point_ecriture ON "checklist_point" FOR ALL
  USING (app_est_interne() OR (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite')))
  WITH CHECK (app_est_interne() OR (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite')));

CREATE TRIGGER audit_checklist_modele AFTER INSERT OR UPDATE OR DELETE ON "checklist_modele"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_checklist_point AFTER INSERT OR UPDATE OR DELETE ON "checklist_point"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- Une étape sans contrôle n'a pas de liste.
ALTER TABLE "modele_etape"
  ADD CONSTRAINT modele_etape_checklist CHECK (checklist_id IS NULL OR controle_requis);

-- 3. « Contrôle requis » sur les tâches ------------------------------------------------------

ALTER TABLE "tache"
  ADD CONSTRAINT tache_checklist CHECK (checklist_id IS NULL OR controle_requis),
  ADD CONSTRAINT tache_controle_demande CHECK (controle_demande_le IS NULL OR controle_requis);

-- Peut contrôler une tâche (L5-2) : jamais son responsable, ni qui y a saisi
-- des heures ; module Qualité
-- ouvert ; tâche ouverte qui demande un contrôle ; et soit qualite.consulter
-- (entité autorisée), soit membre du mandat au rôle contrôleur ou responsable,
-- soit niveau « Peut contrôler » (rang 4 ou plus) sur la prestation de l'étape,
-- ou à défaut sur une prestation que nous réalisons sur le mandat.
CREATE FUNCTION app_peut_controler(p_tache_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_contexte_present() AND NOT app_est_interne() AND app_module_ouvert('qualite')
      AND EXISTS (
        SELECT 1 FROM tache t
        LEFT JOIN modele_etape e ON e.id = t.etape_id
        WHERE t.id = p_tache_id
          AND t.controle_requis
          AND t.statut NOT IN ('terminee', 'annulee')
          AND t.responsable_id <> app_utilisateur_id()
          -- Ni qui a saisi des heures sur la tâche (travail réassigné ensuite).
          AND NOT EXISTS (SELECT 1 FROM saisie_temps s
                          WHERE s.tache_id = t.id AND s.utilisateur_id = app_utilisateur_id())
          AND (
            (app_a_permission('qualite.consulter')
              AND (t.entite_id IS NULL OR app_entite_autorisee(t.entite_id)))
            OR EXISTS (
              SELECT 1 FROM mandat_membre m
              WHERE m.mandat_id = t.mandat_id AND m.utilisateur_id = app_utilisateur_id()
                AND m.role IN ('controleur', 'responsable'))
            OR EXISTS (
              SELECT 1 FROM competence c
              JOIN collaborateur k ON k.id = c.collaborateur_id
              JOIN niveau_competence n ON n.id = c.niveau_id
              WHERE k.utilisateur_id = app_utilisateur_id() AND k.statut = 'actif' AND n.rang >= 4
                AND (c.prestation_id = e.prestation_id
                  OR (e.prestation_id IS NULL AND EXISTS (
                    SELECT 1 FROM mandat_prestation mp
                    WHERE mp.mandat_id = t.mandat_id AND mp.prestation_id = c.prestation_id
                      AND mp.realise_par = 'nous'))))
          )
      )
  $$;

-- La tâche hérite de son étape ; retirer ou changer le contrôle demande
-- qualite.parametrer, ou d'attribuer le mandat sans être le responsable de la
-- tâche ; une tâche « contrôle requis » ne se termine qu'après un contrôle validé
-- (module Qualité ouvert).
CREATE FUNCTION app_tache_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_dernier "ResultatControle";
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
  -- Module Qualité fermé : plus de contrôle possible, donc plus de blocage.
  IF NEW.statut = 'terminee' AND NEW.controle_requis AND app_module_ouvert('qualite')
     AND (TG_OP = 'INSERT' OR OLD.statut <> 'terminee') THEN
    SELECT c.resultat INTO v_dernier FROM controle c
    WHERE c.tache_id = NEW.id ORDER BY c.created_at DESC, c.id DESC LIMIT 1;
    IF v_dernier IS DISTINCT FROM 'valide' THEN
      RAISE EXCEPTION 'Cette tâche demande un contrôle validé avant d''être terminée.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER tache_controle BEFORE INSERT OR UPDATE OF statut, controle_requis, checklist_id, controle_demande_le
  ON "tache" FOR EACH ROW EXECUTE FUNCTION app_tache_controle();

-- 4. Contrôles -------------------------------------------------------------------------------

ALTER TABLE "controle"
  ADD CONSTRAINT controle_commentaire CHECK (commentaire IS NULL OR length(commentaire) <= 2000);
ALTER TABLE "controle_point"
  ADD CONSTRAINT controle_point_libelle CHECK (length(libelle) BETWEEN 1 AND 300);

-- Seule voie d'écriture d'un contrôle (L5-2, L5-3) : quatre yeux, droits,
-- réponse à chaque point de la liste (copiée), cohérence du résultat. Un
-- contrôle « à corriger » renvoie la tâche « en cours » et efface la demande.
CREATE FUNCTION app_enregistrer_controle(
  p_tache_id text, p_resultat text, p_commentaire text, p_reponses jsonb
) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t tache%ROWTYPE;
  v_id text := gen_random_uuid()::text;
  v_libelle text;
  v_commentaire text := nullif(btrim(coalesce(p_commentaire, '')), '');
  v_manque int;
  v_non_conformes int := 0;
  v_obligatoires_nc int := 0;
BEGIN
  IF NOT app_contexte_present() OR app_est_interne() THEN
    RAISE EXCEPTION 'Contrôle réservé à un utilisateur connecté.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO t FROM tache WHERE id = p_tache_id;
  IF NOT FOUND OR NOT t.controle_requis THEN
    RAISE EXCEPTION 'Cette tâche ne demande pas de contrôle.' USING ERRCODE = 'check_violation';
  END IF;
  IF t.statut IN ('terminee', 'annulee') THEN
    RAISE EXCEPTION 'Une tâche terminée ou annulée ne se contrôle plus.' USING ERRCODE = 'check_violation';
  END IF;
  IF t.responsable_id = app_utilisateur_id() THEN
    RAISE EXCEPTION 'Contrôle à quatre yeux : le responsable de la tâche ne la contrôle pas lui-même.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT app_peut_controler(p_tache_id) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas contrôler cette tâche.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_resultat NOT IN ('valide', 'a_corriger') THEN
    RAISE EXCEPTION 'Résultat inconnu.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_reponses IS NULL OR jsonb_typeof(p_reponses) <> 'object' THEN
    p_reponses := '{}'::jsonb;
  END IF;

  IF t.checklist_id IS NOT NULL THEN
    SELECT libelle INTO v_libelle FROM checklist_modele WHERE id = t.checklist_id;
    SELECT count(*) INTO v_manque FROM checklist_point p
    WHERE p.checklist_id = t.checklist_id
      AND coalesce(p_reponses ->> p.id, '') NOT IN ('conforme', 'non_conforme', 'sans_objet');
    IF v_manque > 0 THEN
      RAISE EXCEPTION 'Répondez à chaque point de la liste de contrôle.' USING ERRCODE = 'check_violation';
    END IF;
    SELECT count(*), count(*) FILTER (WHERE p.obligatoire) INTO v_non_conformes, v_obligatoires_nc
    FROM checklist_point p
    WHERE p.checklist_id = t.checklist_id AND p_reponses ->> p.id = 'non_conforme';
  END IF;

  IF p_resultat = 'valide' AND v_obligatoires_nc > 0 THEN
    RAISE EXCEPTION 'Un point obligatoire n''est pas conforme : le contrôle ne peut pas être validé.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF p_resultat = 'a_corriger' AND v_commentaire IS NULL AND v_non_conformes = 0 THEN
    RAISE EXCEPTION 'Dites ce qui est à corriger.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO controle (id, tache_id, mandat_id, entite_id, checklist_id, checklist_libelle,
                        controleur_id, resultat, commentaire)
  VALUES (v_id, t.id, t.mandat_id, t.entite_id, t.checklist_id, v_libelle,
          app_utilisateur_id(), p_resultat::"ResultatControle", v_commentaire);
  IF t.checklist_id IS NOT NULL THEN
    INSERT INTO controle_point (id, controle_id, ordre, libelle, obligatoire, reponse)
    SELECT gen_random_uuid()::text, v_id, p.ordre, p.libelle, p.obligatoire,
           (p_reponses ->> p.id)::"ReponsePoint"
    FROM checklist_point p WHERE p.checklist_id = t.checklist_id;
  END IF;

  IF p_resultat = 'a_corriger' THEN
    UPDATE tache SET controle_demande_le = NULL,
      statut = CASE WHEN statut IN ('a_faire', 'en_attente', 'attente_client') THEN statut ELSE 'en_cours' END
    WHERE id = t.id;
  END IF;
  RETURN v_id;
END;
$$;

-- Lecture : qui voit la tâche (ses propres règles), ou qualite.consulter dans
-- ses entités ; module ouvert. Écriture : la fonction ci-dessus seulement ;
-- l'effacement nLPD détache.
ALTER TABLE "controle" ENABLE ROW LEVEL SECURITY;
CREATE POLICY controle_lecture ON "controle" FOR SELECT USING (
  app_est_interne() OR app_a_permission('nlpd.effacer')
  OR (app_a_permission('qualite.consulter') AND (entite_id IS NULL OR app_entite_autorisee(entite_id)))
  OR (tache_id IS NOT NULL AND EXISTS (SELECT 1 FROM tache t WHERE t.id = controle.tache_id))
);
CREATE POLICY controle_module_actif ON "controle" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_a_permission('nlpd.effacer') OR app_module_ouvert('qualite'));
CREATE POLICY controle_effacement ON "controle" FOR UPDATE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer'));
CREATE POLICY controle_interne ON "controle" FOR ALL
  USING (app_est_interne()) WITH CHECK (app_est_interne());

ALTER TABLE "controle_point" ENABLE ROW LEVEL SECURITY;
CREATE POLICY controle_point_lecture ON "controle_point" FOR SELECT
  USING (EXISTS (SELECT 1 FROM controle c WHERE c.id = controle_point.controle_id));
CREATE POLICY controle_point_interne ON "controle_point" FOR ALL
  USING (app_est_interne()) WITH CHECK (app_est_interne());

CREATE TRIGGER audit_controle AFTER INSERT OR UPDATE OR DELETE ON "controle"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_controle_point AFTER INSERT OR UPDATE OR DELETE ON "controle_point"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
