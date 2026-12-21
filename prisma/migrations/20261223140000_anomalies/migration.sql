-- CreateEnum
CREATE TYPE "GraviteAnomalie" AS ENUM ('mineure', 'majeure');

-- CreateEnum
CREATE TYPE "StatutAnomalie" AS ENUM ('ouverte', 'corrigee', 'acceptee');

-- AlterTable
ALTER TABLE "controle" ADD COLUMN     "prestation_id" TEXT,
ADD COLUMN     "tache_correction_id" TEXT;

-- CreateTable
CREATE TABLE "cause_anomalie" (
    "id" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cause_anomalie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anomalie" (
    "id" TEXT NOT NULL,
    "controle_id" TEXT NOT NULL,
    "controle_point_id" TEXT,
    "cause_id" TEXT NOT NULL,
    "description" TEXT,
    "gravite" "GraviteAnomalie" NOT NULL,
    "statut" "StatutAnomalie" NOT NULL DEFAULT 'ouverte',
    "traitee_le" TIMESTAMP(3),
    "traitee_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anomalie_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cause_anomalie_libelle_key" ON "cause_anomalie"("libelle");

-- CreateIndex
CREATE INDEX "anomalie_controle_id_idx" ON "anomalie"("controle_id");

-- CreateIndex
CREATE INDEX "anomalie_statut_created_at_idx" ON "anomalie"("statut", "created_at");

-- CreateIndex
CREATE INDEX "anomalie_cause_id_created_at_idx" ON "anomalie"("cause_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "controle_tache_correction_id_key" ON "controle"("tache_correction_id");

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controle" ADD CONSTRAINT "controle_tache_correction_id_fkey" FOREIGN KEY ("tache_correction_id") REFERENCES "tache"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomalie" ADD CONSTRAINT "anomalie_controle_id_fkey" FOREIGN KEY ("controle_id") REFERENCES "controle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomalie" ADD CONSTRAINT "anomalie_controle_point_id_fkey" FOREIGN KEY ("controle_point_id") REFERENCES "controle_point"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomalie" ADD CONSTRAINT "anomalie_cause_id_fkey" FOREIGN KEY ("cause_id") REFERENCES "cause_anomalie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anomalie" ADD CONSTRAINT "anomalie_traitee_par_id_fkey" FOREIGN KEY ("traitee_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- =====================================================================
-- FMS lot 5, étape 5.1 : anomalies et causes, tâche de correction (L5-3).
-- Une anomalie est un fait, pas une faute : les statistiques portent sur
-- les causes, jamais sur les personnes.
-- =====================================================================

-- Causes d'anomalie : référentiel de départ (exemples, remplacés par la fiduciaire).
ALTER TABLE "cause_anomalie"
  ADD CONSTRAINT cause_anomalie_libelle CHECK (char_length(btrim(libelle)) BETWEEN 1 AND 120),
  ADD CONSTRAINT cause_anomalie_ordre CHECK (ordre BETWEEN 0 AND 999);
CREATE TRIGGER cause_anomalie_controle BEFORE INSERT OR UPDATE ON "cause_anomalie"
  FOR EACH ROW EXECUTE FUNCTION app_checklist_controle();

INSERT INTO "cause_anomalie" (id, libelle, ordre, updated_at) VALUES
  (gen_random_uuid()::text, 'Erreur de saisie', 1, now()),
  (gen_random_uuid()::text, 'Pièce manquante', 2, now()),
  (gen_random_uuid()::text, 'Mauvaise imputation', 3, now()),
  (gen_random_uuid()::text, 'Délai non tenu', 4, now()),
  (gen_random_uuid()::text, 'Erreur de calcul', 5, now()),
  (gen_random_uuid()::text, 'Autre', 99, now());

ALTER TABLE "cause_anomalie" ENABLE ROW LEVEL SECURITY;
CREATE POLICY cause_anomalie_lecture ON "cause_anomalie" FOR SELECT
  USING (app_est_interne() OR app_contexte_present());
CREATE POLICY cause_anomalie_module_actif ON "cause_anomalie" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_a_permission('nlpd.effacer') OR app_module_ouvert('qualite'));
CREATE POLICY cause_anomalie_ecriture ON "cause_anomalie" FOR ALL
  USING (app_est_interne() OR (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite')))
  WITH CHECK (app_est_interne() OR (app_a_permission('qualite.parametrer') AND app_module_ouvert('qualite')));
CREATE TRIGGER audit_cause_anomalie AFTER INSERT OR UPDATE OR DELETE ON "cause_anomalie"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- Anomalies : écrites par les fonctions ci-dessous seulement.
ALTER TABLE "anomalie"
  ADD CONSTRAINT anomalie_description CHECK (description IS NULL OR char_length(description) <= 2000),
  ADD CONSTRAINT anomalie_traitement CHECK ((statut = 'ouverte') = (traitee_le IS NULL));

ALTER TABLE "anomalie" ENABLE ROW LEVEL SECURITY;
CREATE POLICY anomalie_lecture ON "anomalie" FOR SELECT
  USING (EXISTS (SELECT 1 FROM controle c WHERE c.id = anomalie.controle_id));
CREATE POLICY anomalie_module_actif ON "anomalie" AS RESTRICTIVE FOR SELECT
  USING (app_est_interne() OR app_a_permission('nlpd.effacer') OR app_module_ouvert('qualite'));
CREATE POLICY anomalie_effacement ON "anomalie" FOR UPDATE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer'));
CREATE POLICY anomalie_interne ON "anomalie" FOR ALL
  USING (app_est_interne()) WITH CHECK (app_est_interne());
CREATE TRIGGER audit_anomalie AFTER INSERT OR UPDATE OR DELETE ON "anomalie"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

CREATE INDEX controle_prestation_date ON "controle" (prestation_id, created_at);

-- Enregistrer un contrôle (remplace la version de l'étape 5.0) : réponses aux
-- points, anomalies (une par point non conforme, avec sa cause ; une libre en
-- plus), et pour « à corriger » la tâche de correction de son responsable.
-- p_anomalies : { "<id du point>": {cause, gravite, description}, "libre": {...} }.
DROP FUNCTION app_enregistrer_controle(text, text, text, jsonb);
CREATE FUNCTION app_enregistrer_controle(
  p_tache_id text, p_resultat text, p_commentaire text, p_reponses jsonb, p_anomalies jsonb
) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t tache%ROWTYPE;
  p record;
  v_id text := gen_random_uuid()::text;
  v_point text;
  v_libelle text;
  v_prestation text;
  v_commentaire text := nullif(btrim(coalesce(p_commentaire, '')), '');
  v_manque int;
  v_obligatoires_nc int := 0;
  v_anomalies int := 0;
  v_majeures int := 0;
  v_saisie jsonb;
  v_cause text;
  v_gravite text;
  v_description text;
  v_correction text;
  v_texte text;
  v_moi text := app_utilisateur_id();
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
  IF t.responsable_id = v_moi THEN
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
  IF p_anomalies IS NULL OR jsonb_typeof(p_anomalies) <> 'object' THEN
    p_anomalies := '{}'::jsonb;
  END IF;

  IF t.checklist_id IS NOT NULL THEN
    SELECT libelle INTO v_libelle FROM checklist_modele WHERE id = t.checklist_id;
    SELECT count(*) INTO v_manque FROM checklist_point cp
    WHERE cp.checklist_id = t.checklist_id
      AND coalesce(p_reponses ->> cp.id, '') NOT IN ('conforme', 'non_conforme', 'sans_objet');
    IF v_manque > 0 THEN
      RAISE EXCEPTION 'Répondez à chaque point de la liste de contrôle.' USING ERRCODE = 'check_violation';
    END IF;
    SELECT count(*) FILTER (WHERE cp.obligatoire) INTO v_obligatoires_nc
    FROM checklist_point cp
    WHERE cp.checklist_id = t.checklist_id AND p_reponses ->> cp.id = 'non_conforme';
  END IF;
  IF p_resultat = 'valide' AND v_obligatoires_nc > 0 THEN
    RAISE EXCEPTION 'Un point obligatoire n''est pas conforme : le contrôle ne peut pas être validé.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(e.prestation_id, cm.prestation_id) INTO v_prestation
  FROM (SELECT 1) x
  LEFT JOIN modele_etape e ON e.id = t.etape_id
  LEFT JOIN checklist_modele cm ON cm.id = t.checklist_id;

  INSERT INTO controle (id, tache_id, mandat_id, entite_id, checklist_id, checklist_libelle,
                        prestation_id, controleur_id, resultat, commentaire)
  VALUES (v_id, t.id, t.mandat_id, t.entite_id, t.checklist_id, v_libelle,
          v_prestation, v_moi, p_resultat::"ResultatControle", v_commentaire);

  -- Points copiés ; chaque point non conforme devient une anomalie, avec sa cause.
  FOR p IN SELECT cp.* FROM checklist_point cp
           WHERE t.checklist_id IS NOT NULL AND cp.checklist_id = t.checklist_id
           ORDER BY cp.ordre, cp.created_at LOOP
    v_point := gen_random_uuid()::text;
    INSERT INTO controle_point (id, controle_id, ordre, libelle, obligatoire, reponse)
    VALUES (v_point, v_id, p.ordre, p.libelle, p.obligatoire, (p_reponses ->> p.id)::"ReponsePoint");
    IF p_reponses ->> p.id = 'non_conforme' THEN
      v_saisie := coalesce(p_anomalies -> p.id, '{}'::jsonb);
      SELECT id INTO v_cause FROM cause_anomalie WHERE id = v_saisie ->> 'cause' AND actif;
      IF v_cause IS NULL THEN
        RAISE EXCEPTION 'Indiquez la cause de chaque point non conforme.' USING ERRCODE = 'check_violation';
      END IF;
      v_gravite := CASE WHEN v_saisie ->> 'gravite' IN ('mineure', 'majeure') THEN v_saisie ->> 'gravite'
                        WHEN p.obligatoire THEN 'majeure' ELSE 'mineure' END;
      INSERT INTO anomalie (id, controle_id, controle_point_id, cause_id, description, gravite,
                            statut, traitee_le, traitee_par_id)
      VALUES (gen_random_uuid()::text, v_id, v_point, v_cause,
              left(nullif(btrim(coalesce(v_saisie ->> 'description', '')), ''), 2000),
              v_gravite::"GraviteAnomalie",
              CASE WHEN p_resultat = 'valide' THEN 'acceptee' ELSE 'ouverte' END::"StatutAnomalie",
              CASE WHEN p_resultat = 'valide' THEN now() END,
              CASE WHEN p_resultat = 'valide' THEN v_moi END);
      v_anomalies := v_anomalies + 1;
      IF v_gravite = 'majeure' THEN v_majeures := v_majeures + 1; END IF;
    END IF;
  END LOOP;

  -- Une anomalie libre, hors liste.
  v_saisie := coalesce(p_anomalies -> 'libre', '{}'::jsonb);
  v_description := left(nullif(btrim(coalesce(v_saisie ->> 'description', '')), ''), 2000);
  v_cause := NULL;
  IF nullif(v_saisie ->> 'cause', '') IS NOT NULL OR v_description IS NOT NULL THEN
    SELECT id INTO v_cause FROM cause_anomalie WHERE id = v_saisie ->> 'cause' AND actif;
    IF v_cause IS NULL THEN
      RAISE EXCEPTION 'Indiquez la cause de l''anomalie.' USING ERRCODE = 'check_violation';
    END IF;
    v_gravite := CASE WHEN v_saisie ->> 'gravite' = 'majeure' THEN 'majeure' ELSE 'mineure' END;
    INSERT INTO anomalie (id, controle_id, cause_id, description, gravite, statut, traitee_le, traitee_par_id)
    VALUES (gen_random_uuid()::text, v_id, v_cause, v_description, v_gravite::"GraviteAnomalie",
            CASE WHEN p_resultat = 'valide' THEN 'acceptee' ELSE 'ouverte' END::"StatutAnomalie",
            CASE WHEN p_resultat = 'valide' THEN now() END,
            CASE WHEN p_resultat = 'valide' THEN v_moi END);
    v_anomalies := v_anomalies + 1;
    IF v_gravite = 'majeure' THEN v_majeures := v_majeures + 1; END IF;
  END IF;

  IF p_resultat = 'valide' AND v_majeures > 0 THEN
    RAISE EXCEPTION 'Une anomalie majeure demande « À corriger ».' USING ERRCODE = 'check_violation';
  END IF;
  IF p_resultat = 'a_corriger' AND v_commentaire IS NULL AND v_anomalies = 0 THEN
    RAISE EXCEPTION 'Dites ce qui est à corriger.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_resultat = 'valide' THEN
    -- Le travail validé clôt les anomalies encore ouvertes des contrôles précédents.
    UPDATE anomalie a SET statut = 'corrigee', traitee_le = now(), traitee_par_id = v_moi
    FROM controle c
    WHERE a.controle_id = c.id AND c.tache_id = t.id AND c.id <> v_id AND a.statut = 'ouverte';
  ELSE
    UPDATE tache SET controle_demande_le = NULL,
      statut = CASE WHEN statut IN ('a_faire', 'en_attente', 'attente_client') THEN statut ELSE 'en_cours' END
    WHERE id = t.id;

    -- Tâche de correction pour le responsable (L5-3), avec les anomalies.
    SELECT string_agg('- ' || ca.libelle || ' (' || a.gravite || ')'
                      || coalesce(' : ' || cpt.libelle, '') || coalesce(' — ' || a.description, ''),
                      E'\n' ORDER BY cpt.ordre NULLS LAST, a.created_at)
      INTO v_texte
    FROM anomalie a
    JOIN cause_anomalie ca ON ca.id = a.cause_id
    LEFT JOIN controle_point cpt ON cpt.id = a.controle_point_id
    WHERE a.controle_id = v_id;
    v_correction := gen_random_uuid()::text;
    INSERT INTO tache (id, titre, description, responsable_id, cree_par_id, client_id, entite_id,
                       mandat_id, echeance, priorite, statut, updated_at)
    VALUES (v_correction, left('Corriger : ' || t.titre, 200),
            left(concat_ws(E'\n\n', 'Contrôle « à corriger » de la tâche « ' || t.titre || ' ».',
                           v_commentaire, v_texte), 5000),
            t.responsable_id, v_moi, t.client_id, t.entite_id, t.mandat_id,
            app_ajouter_jours_ouvrables(current_date, 3), 'haute', 'a_faire', now());
    UPDATE controle SET tache_correction_id = v_correction WHERE id = v_id;
  END IF;
  RETURN v_id;
END;
$$;

-- La tâche de correction terminée corrige les anomalies ouvertes de son contrôle.
CREATE FUNCTION app_correction_terminee() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut = 'terminee' AND OLD.statut IS DISTINCT FROM 'terminee' THEN
    UPDATE anomalie a SET statut = 'corrigee', traitee_le = now(),
      traitee_par_id = coalesce(nullif(app_utilisateur_id(), ''), NEW.responsable_id)
    FROM controle c
    WHERE c.tache_correction_id = NEW.id AND a.controle_id = c.id AND a.statut = 'ouverte';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER tache_correction_terminee AFTER UPDATE OF statut ON "tache"
  FOR EACH ROW EXECUTE FUNCTION app_correction_terminee();

-- Traiter une anomalie à la main : corrigée ou acceptée (la direction, ou le
-- contrôleur qui l'a relevée) ; module ouvert.
CREATE FUNCTION app_traiter_anomalie(p_anomalie_id text, p_statut text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_controle controle%ROWTYPE;
  v_statut "StatutAnomalie";
BEGIN
  IF NOT app_contexte_present() OR app_est_interne() OR NOT app_module_ouvert('qualite') THEN
    RAISE EXCEPTION 'Vous ne pouvez pas traiter cette anomalie.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_statut NOT IN ('corrigee', 'acceptee') THEN
    RAISE EXCEPTION 'Statut inconnu.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT c.* INTO v_controle
  FROM anomalie a JOIN controle c ON c.id = a.controle_id WHERE a.id = p_anomalie_id;
  SELECT a.statut INTO v_statut FROM anomalie a WHERE a.id = p_anomalie_id;
  IF v_statut IS NULL OR NOT (
       (app_a_permission('qualite.consulter')
        AND (v_controle.entite_id IS NULL OR app_entite_autorisee(v_controle.entite_id)))
       OR v_controle.controleur_id = app_utilisateur_id()) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas traiter cette anomalie.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_statut <> 'ouverte' THEN
    RAISE EXCEPTION 'Cette anomalie est déjà traitée.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE anomalie SET statut = p_statut::"StatutAnomalie", traitee_le = now(),
    traitee_par_id = app_utilisateur_id()
  WHERE id = p_anomalie_id;
END;
$$;

-- Reprise : la prestation des contrôles déjà faits.
UPDATE controle c SET prestation_id = coalesce(e.prestation_id, cm.prestation_id)
FROM tache t
LEFT JOIN modele_etape e ON e.id = t.etape_id
LEFT JOIN checklist_modele cm ON cm.id = t.checklist_id
WHERE t.id = c.tache_id;
