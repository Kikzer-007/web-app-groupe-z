-- FMS lot 1, étape 1.6 : rattachement des tâches et échéances au mandat
-- (docs/plans/fms-lot-1.md § 4.5). Colonne facultative ; même client et même
-- entité que le mandat ; remplie automatiquement à la création quand le
-- client a un mandat non terminé dans l'entité (il n'y en a qu'un, index
-- mandat_un_en_cours).

-- AlterTable
ALTER TABLE "echeance" ADD COLUMN     "mandat_id" TEXT;

-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "mandat_id" TEXT;

-- CreateIndex
CREATE INDEX "echeance_mandat_id_idx" ON "echeance"("mandat_id");

-- CreateIndex
CREATE INDEX "tache_mandat_id_idx" ON "tache"("mandat_id");

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "echeance" ADD CONSTRAINT "echeance_mandat_id_fkey" FOREIGN KEY ("mandat_id") REFERENCES "mandat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Mandat non terminé d'un client dans une entité. SECURITY DEFINER : le
-- rattachement ne dépend pas de ce que l'auteur de la tâche voit des mandats.
CREATE FUNCTION app_mandat_ouvert(p_client_id text, p_entite_id text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id FROM mandat
    WHERE client_id = p_client_id AND entite_id = p_entite_id AND statut <> 'termine'
  $$;

CREATE FUNCTION app_mandat_coherent(p_mandat_id text, p_client_id text, p_entite_id text)
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM mandat
                   WHERE id = p_mandat_id AND client_id = p_client_id AND entite_id = p_entite_id)
  $$;

CREATE FUNCTION app_rattachement_mandat() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.mandat_id IS NOT DISTINCT FROM OLD.mandat_id
     AND (NEW.client_id IS DISTINCT FROM OLD.client_id
          OR NEW.entite_id IS DISTINCT FROM OLD.entite_id) THEN
    -- Le client ou l'entité change : le rattachement se recalcule.
    NEW.mandat_id := NULL;
  END IF;
  IF NEW.mandat_id IS NULL THEN
    IF (TG_OP = 'INSERT' OR NEW.client_id IS DISTINCT FROM OLD.client_id
        OR NEW.entite_id IS DISTINCT FROM OLD.entite_id)
       AND NEW.client_id IS NOT NULL AND NEW.entite_id IS NOT NULL THEN
      NEW.mandat_id := app_mandat_ouvert(NEW.client_id, NEW.entite_id);
    END IF;
    RETURN NEW;
  END IF;
  IF NOT app_mandat_coherent(NEW.mandat_id, NEW.client_id, NEW.entite_id) THEN
    RAISE EXCEPTION 'Le mandat rattaché doit être celui du même client et de la même entité.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tache_rattachement_mandat
  BEFORE INSERT OR UPDATE OF mandat_id, client_id, entite_id ON "tache"
  FOR EACH ROW EXECUTE FUNCTION app_rattachement_mandat();
CREATE TRIGGER echeance_rattachement_mandat
  BEFORE INSERT OR UPDATE OF mandat_id, client_id, entite_id ON "echeance"
  FOR EACH ROW EXECUTE FUNCTION app_rattachement_mandat();
