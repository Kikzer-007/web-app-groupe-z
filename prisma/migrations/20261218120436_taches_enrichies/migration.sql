-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TacheStatut" ADD VALUE 'en_attente';
ALTER TYPE "TacheStatut" ADD VALUE 'attente_client';

-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "attente_client_depuis" TIMESTAMP(3),
ADD COLUMN     "debloquee_le" TIMESTAMP(3),
ADD COLUMN     "delai_deblocage_jours" INTEGER,
ADD COLUMN     "duree_prevue_minutes" INTEGER;

-- CreateTable
CREATE TABLE "tache_dependance" (
    "id" TEXT NOT NULL,
    "tache_id" TEXT NOT NULL,
    "bloquee_par_id" TEXT NOT NULL,
    "cree_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tache_dependance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_commentaire" (
    "id" TEXT NOT NULL,
    "tache_id" TEXT NOT NULL,
    "auteur_id" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tache_commentaire_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tache_dependance_bloquee_par_id_idx" ON "tache_dependance"("bloquee_par_id");

-- CreateIndex
CREATE UNIQUE INDEX "tache_dependance_tache_id_bloquee_par_id_key" ON "tache_dependance"("tache_id", "bloquee_par_id");

-- CreateIndex
CREATE INDEX "tache_commentaire_tache_id_created_at_idx" ON "tache_commentaire"("tache_id", "created_at");

-- AddForeignKey
ALTER TABLE "tache_dependance" ADD CONSTRAINT "tache_dependance_tache_id_fkey" FOREIGN KEY ("tache_id") REFERENCES "tache"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_dependance" ADD CONSTRAINT "tache_dependance_bloquee_par_id_fkey" FOREIGN KEY ("bloquee_par_id") REFERENCES "tache"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_dependance" ADD CONSTRAINT "tache_dependance_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_commentaire" ADD CONSTRAINT "tache_commentaire_tache_id_fkey" FOREIGN KEY ("tache_id") REFERENCES "tache"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_commentaire" ADD CONSTRAINT "tache_commentaire_auteur_id_fkey" FOREIGN KEY ("auteur_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- FMS lot 2, étape 2.1 : tâches enrichies (statuts, dépendances, commentaires).
-- Les nouvelles valeurs d'enum ne sont utilisées que dans des corps de
-- fonctions (évalués à l'appel), jamais pendant cette migration.
-- =============================================================================

ALTER TABLE "tache" ADD CONSTRAINT tache_duree_prevue_quart_heure
  CHECK (duree_prevue_minutes IS NULL OR (duree_prevue_minutes > 0 AND duree_prevue_minutes % 15 = 0));
ALTER TABLE "tache" ADD CONSTRAINT tache_delai_deblocage_positif
  CHECK (delai_deblocage_jours IS NULL OR delai_deblocage_jours BETWEEN 0 AND 365);
ALTER TABLE "tache_dependance" ADD CONSTRAINT tache_dependance_pas_elle_meme
  CHECK (tache_id <> bloquee_par_id);
ALTER TABLE "tache_commentaire" ADD CONSTRAINT tache_commentaire_texte
  CHECK (length(btrim(texte)) BETWEEN 1 AND 5000);

-- 1. Jours ouvrables (lundi à vendredi ; les jours fériés viendront avec le calendrier).
CREATE FUNCTION app_ajouter_jours_ouvrables(p_depart date, p_jours integer) RETURNS date
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_jour date := p_depart;
  v_reste integer := greatest(p_jours, 0);
BEGIN
  WHILE v_reste > 0 LOOP
    v_jour := v_jour + 1;
    IF extract(isodow FROM v_jour) < 6 THEN
      v_reste := v_reste - 1;
    END IF;
  END LOOP;
  RETURN v_jour;
END;
$$;

-- Tâche ouverte qui bloque encore `p_tache_id`.
CREATE FUNCTION app_tache_bloquee(p_tache_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM tache_dependance d JOIN tache b ON b.id = d.bloquee_par_id
      WHERE d.tache_id = p_tache_id AND b.statut NOT IN ('terminee', 'annulee')
    )
  $$;

-- 2. Statut d'une tâche : une tâche encore bloquée reste « en attente » ;
--    l'attente du client est horodatée.
CREATE FUNCTION app_tache_statut() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut IN ('a_faire', 'en_cours', 'attente_client') AND TG_OP = 'UPDATE'
     AND app_tache_bloquee(NEW.id) THEN
    NEW.statut := 'en_attente';
  END IF;
  IF NEW.statut = 'en_attente' AND TG_OP = 'UPDATE' AND OLD.statut <> 'en_attente'
     AND NOT app_tache_bloquee(NEW.id) THEN
    RAISE EXCEPTION 'Une tâche ne passe « en attente » que si une autre tâche la bloque.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.statut = 'en_attente' AND TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Une tâche ne naît pas « en attente » : ajoutez ses dépendances.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.statut = 'attente_client' THEN
    IF TG_OP = 'INSERT' OR OLD.statut <> 'attente_client' THEN
      NEW.attente_client_depuis := now();
    END IF;
  ELSE
    NEW.attente_client_depuis := NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER tache_statut
  BEFORE INSERT OR UPDATE OF statut ON "tache"
  FOR EACH ROW EXECUTE FUNCTION app_tache_statut();

-- Recalcule l'état d'une tâche selon ses tâches bloquantes. Au déblocage, la
-- tâche repasse « à faire » et reçoit son échéance relative s'il y en a une.
CREATE FUNCTION app_tache_recalculer_blocage(p_tache_id text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tache tache%ROWTYPE;
  v_aujourdhui date := (now() AT TIME ZONE 'Europe/Zurich')::date;
BEGIN
  SELECT * INTO v_tache FROM tache WHERE id = p_tache_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF app_tache_bloquee(p_tache_id) THEN
    IF v_tache.statut IN ('a_faire', 'en_cours', 'attente_client') THEN
      UPDATE tache SET statut = 'en_attente' WHERE id = p_tache_id;
    END IF;
  ELSIF v_tache.statut = 'en_attente' THEN
    UPDATE tache
    SET statut = 'a_faire',
        debloquee_le = now(),
        echeance = CASE
          WHEN delai_deblocage_jours IS NOT NULL
            THEN app_ajouter_jours_ouvrables(v_aujourdhui, delai_deblocage_jours)
          ELSE echeance
        END
    WHERE id = p_tache_id;
  END IF;
END;
$$;

-- 3. Fin (ou annulation) d'une tâche : ses tâches dépendantes sont recalculées.
CREATE FUNCTION app_tache_debloquer_suivantes() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_suivante text;
BEGIN
  IF (NEW.statut IN ('terminee', 'annulee')) <> (OLD.statut IN ('terminee', 'annulee')) THEN
    FOR v_suivante IN SELECT d.tache_id FROM tache_dependance d WHERE d.bloquee_par_id = NEW.id LOOP
      PERFORM app_tache_recalculer_blocage(v_suivante);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER tache_debloquer_suivantes
  AFTER UPDATE OF statut ON "tache"
  FOR EACH ROW EXECUTE FUNCTION app_tache_debloquer_suivantes();

-- 4. Dépendances : pas de boucle, pas sur une tâche close ; recalcul après ajout
--    ou retrait.
CREATE FUNCTION app_tache_dependance_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM tache t WHERE t.id = NEW.tache_id AND t.statut IN ('terminee', 'annulee')) THEN
    RAISE EXCEPTION 'Une tâche terminée ou annulée ne peut plus être bloquée.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    WITH RECURSIVE amont(id) AS (
      SELECT NEW.bloquee_par_id
      UNION
      SELECT d.bloquee_par_id FROM tache_dependance d JOIN amont a ON d.tache_id = a.id
    )
    SELECT 1 FROM amont WHERE id = NEW.tache_id
  ) THEN
    RAISE EXCEPTION 'Cette dépendance créerait une boucle entre les tâches.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER tache_dependance_controle
  BEFORE INSERT OR UPDATE ON "tache_dependance"
  FOR EACH ROW EXECUTE FUNCTION app_tache_dependance_controle();

CREATE FUNCTION app_tache_dependance_recalcul() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM app_tache_recalculer_blocage(OLD.tache_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM app_tache_recalculer_blocage(NEW.tache_id);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER tache_dependance_recalcul
  AFTER INSERT OR UPDATE OR DELETE ON "tache_dependance"
  FOR EACH ROW EXECUTE FUNCTION app_tache_dependance_recalcul();

-- 5. Commentaires : auteur, tâche et date figés ; modifiables 15 minutes.
CREATE FUNCTION app_tache_commentaire_fige() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tache_id <> OLD.tache_id OR NEW.auteur_id <> OLD.auteur_id OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Seul le texte d''un commentaire peut être modifié.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER tache_commentaire_fige
  BEFORE UPDATE ON "tache_commentaire"
  FOR EACH ROW EXECUTE FUNCTION app_tache_commentaire_fige();

-- La base est en UTC, les horodatages Prisma aussi.
CREATE FUNCTION app_commentaire_modifiable(p_auteur_id text, p_cree_le timestamp) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT p_auteur_id = app_utilisateur_id()
       AND p_cree_le > (now() AT TIME ZONE 'UTC') - interval '15 minutes'
  $$;

-- 6. Visibilité : celle des tâches (la sous-requête passe par la RLS de `tache`).
ALTER TABLE "tache_dependance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tache_dependance_lecture ON "tache_dependance" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd()
    OR EXISTS (SELECT 1 FROM tache t WHERE t.id = tache_id)
    OR EXISTS (SELECT 1 FROM tache t WHERE t.id = bloquee_par_id)
  )
);
CREATE POLICY tache_dependance_module_actif ON "tache_dependance" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY tache_dependance_creation ON "tache_dependance" FOR INSERT WITH CHECK (
  app_est_interne() OR (
    app_a_permission('tache.gerer')
    AND cree_par_id = app_utilisateur_id()
    AND EXISTS (SELECT 1 FROM tache t WHERE t.id = tache_id)
    AND EXISTS (SELECT 1 FROM tache t WHERE t.id = bloquee_par_id)
  )
);
CREATE POLICY tache_dependance_suppression ON "tache_dependance" FOR DELETE USING (
  app_est_interne() OR app_a_permission('nlpd.effacer') OR (
    app_a_permission('tache.gerer') AND EXISTS (SELECT 1 FROM tache t WHERE t.id = tache_id)
  )
);

ALTER TABLE "tache_commentaire" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tache_commentaire_lecture ON "tache_commentaire" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd() OR EXISTS (SELECT 1 FROM tache t WHERE t.id = tache_id)
  )
);
CREATE POLICY tache_commentaire_module_actif ON "tache_commentaire" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY tache_commentaire_creation ON "tache_commentaire" FOR INSERT WITH CHECK (
  app_est_interne() OR (
    app_a_permission('tache.gerer')
    AND auteur_id = app_utilisateur_id()
    AND EXISTS (SELECT 1 FROM tache t WHERE t.id = tache_id)
  )
);
CREATE POLICY tache_commentaire_modification ON "tache_commentaire" FOR UPDATE
  USING (app_a_permission('tache.gerer') AND app_commentaire_modifiable(auteur_id, created_at))
  WITH CHECK (auteur_id = app_utilisateur_id());
CREATE POLICY tache_commentaire_suppression ON "tache_commentaire" FOR DELETE USING (
  app_est_interne() OR app_a_permission('nlpd.effacer')
  OR (app_a_permission('tache.gerer') AND app_commentaire_modifiable(auteur_id, created_at))
);

-- 7. Journal. Le texte d'un commentaire n'est pas recopié dans le journal (il
--    peut contenir des données personnelles que l'effacement nLPD doit atteindre).
CREATE TRIGGER audit_tache_dependance  AFTER INSERT OR UPDATE OR DELETE ON "tache_dependance"  FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_tache_commentaire AFTER INSERT OR UPDATE OR DELETE ON "tache_commentaire" FOR EACH ROW EXECUTE FUNCTION audit_modification('texte');
