-- AlterTable
ALTER TABLE "tache" ADD COLUMN     "declenchement_id" TEXT,
ALTER COLUMN "cree_par_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "tache_declenchement_id_idx" ON "tache"("declenchement_id");

-- AddForeignKey
ALTER TABLE "tache" ADD CONSTRAINT "tache_declenchement_id_fkey" FOREIGN KEY ("declenchement_id") REFERENCES "declenchement_regle"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Phase 3, étape 2 : le moteur de règles (acteur `systeme`, libellé
-- « moteur-regles ») crée des tâches sans auteur humain : `cree_par_id` devient
-- facultatif et `declenchement_id` relie la tâche à la règle qui l'a produite.
-- Une tâche porte soit un auteur, soit un déclenchement, jamais ni l'un ni l'autre.
-- ---------------------------------------------------------------------------
ALTER TABLE "tache" ADD CONSTRAINT tache_origine_connue
  CHECK (cree_par_id IS NOT NULL OR declenchement_id IS NOT NULL);
