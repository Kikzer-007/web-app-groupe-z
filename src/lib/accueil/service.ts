import type { DbContextuel } from "@/lib/db";
import { Prisma } from "@/lib/db";
import { LIMITE_DERNIERS_CLIENTS, ordonnerDerniersClients } from "./regles";

/**
 * Derniers clients consultés par l'utilisateur : tirés du journal d'audit
 * (chaque ouverture de fiche y laisse une ligne `lecture` / `client`), pas
 * d'une table dédiée. RLS : l'utilisateur ne lit que ses propres lignes de
 * journal, et seulement les fiches qu'il peut encore voir.
 */
export async function chargerDerniersClients(db: DbContextuel, utilisateurId: string) {
  const lectures = await db.$queryRaw<{ client_id: string; derniere: Date }[]>(
    Prisma.sql`SELECT client_id, max(horodatage) AS derniere FROM journal_audit
      WHERE utilisateur_id = ${utilisateurId} AND action = 'lecture' AND ressource = 'client'
        AND client_id IS NOT NULL
      GROUP BY client_id ORDER BY derniere DESC LIMIT ${LIMITE_DERNIERS_CLIENTS * 2}`,
  );
  if (lectures.length === 0) return [];
  const clients = await db.client.findMany({
    where: { id: { in: lectures.map((l) => l.client_id) } },
    select: {
      id: true,
      numeroGroupe: true,
      nom: true,
      statut: true,
      entites: { select: { statut: true, entite: { select: { code: true } } } },
    },
  });
  return ordonnerDerniersClients(
    lectures.map((l) => ({ clientId: l.client_id, derniereLecture: l.derniere })),
    clients,
  );
}

export type DernierClient = Awaited<ReturnType<typeof chargerDerniersClients>>[number];
