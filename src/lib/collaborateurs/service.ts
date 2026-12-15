import "server-only";
import type { DbContextuel } from "@/lib/db";

/**
 * Lectures du module Collaborateurs (FMS lot 0, étape 0.7). La base décide de
 * ce qui est visible (RLS) ; ces fonctions ne font que charger.
 */

export type AbsencePublique = { collaborateurId: string; du: Date; au: Date; taux: number };

/**
 * Absences sans leur type, pour les collaborateurs visibles : ce que voient
 * les collègues et le responsable d'équipe (« absent »).
 */
export async function absencesPubliques(
  db: DbContextuel,
  du: string,
  au: string,
): Promise<AbsencePublique[]> {
  const lignes = await db.$queryRaw<
    { collaborateur_id: string; du: Date; au: Date; taux: number }[]
  >`SELECT collaborateur_id, du, au, taux FROM app_absences_publiques(${du}::date, ${au}::date)`;
  return lignes.map((l) => ({
    collaborateurId: l.collaborateur_id,
    du: l.du,
    au: l.au,
    taux: l.taux,
  }));
}

export const SELECTION_ANNUAIRE = {
  id: true,
  fonction: true,
  statut: true,
  utilisateur: {
    select: {
      id: true,
      prenom: true,
      nom: true,
      email: true,
      actif: true,
      roles: { select: { role: { select: { libelle: true, actif: true } } } },
    },
  },
  equipe: { select: { id: true, libelle: true, entite: { select: { code: true } } } },
  superieur: { select: { id: true, prenom: true, nom: true } },
} as const;
