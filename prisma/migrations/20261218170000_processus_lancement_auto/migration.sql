-- CreateEnum
CREATE TYPE "LancementProcessus" AS ENUM ('manuel', 'debut_periode', 'fin_periode');

-- AlterTable
ALTER TABLE "modele_processus" ADD COLUMN     "lancement" "LancementProcessus" NOT NULL DEFAULT 'manuel';


ALTER TABLE "processus" ADD COLUMN "automatique" BOOLEAN NOT NULL DEFAULT false;

-- =============================================================================
-- FMS lot 2, étape 2.4 : lancement automatique des processus par le cron
-- quotidien (`/api/cron/processus`). Seul un modèle périodique lié à une
-- prestation se lance seul : sur chaque mandat actif de son entité qui a cette
-- prestation « réalisée par nous ». Un processus existant (même annulé) n'est
-- jamais recréé (contrainte unique modèle, mandat, période).
-- =============================================================================

ALTER TABLE "modele_processus" ADD CONSTRAINT modele_processus_lancement_auto CHECK (
  lancement = 'manuel' OR (recurrence <> 'aucune' AND prestation_id IS NOT NULL)
);

-- Une tâche vient d'un humain, d'une règle, d'une relance ou d'un processus
-- (les tâches d'un processus lancé par le cron n'ont pas d'auteur).
ALTER TABLE "tache" DROP CONSTRAINT tache_origine_connue;
ALTER TABLE "tache" ADD CONSTRAINT tache_origine_connue CHECK (
  cree_par_id IS NOT NULL OR declenchement_id IS NOT NULL OR relance_id IS NOT NULL
  OR processus_id IS NOT NULL
);
