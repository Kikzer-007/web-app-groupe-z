import "server-only";
import type { DbContextuel } from "@/lib/db";

/** Contacts d'un client, principal d'abord, avec leurs autres clients visibles. */
export async function chargerContactsClient(db: DbContextuel, clientId: string) {
  const liens = await db.contactClient.findMany({
    where: { clientId },
    select: {
      id: true,
      role: true,
      principal: true,
      contact: {
        select: {
          id: true,
          nom: true,
          prenom: true,
          fonction: true,
          email: true,
          telephone: true,
          mobile: true,
          langue: true,
          remarque: true,
          clients: {
            where: { clientId: { not: clientId } },
            select: { client: { select: { id: true, nom: true, numeroGroupe: true } } },
            orderBy: { client: { nom: "asc" } },
          },
        },
      },
    },
    orderBy: [{ principal: "desc" }, { contact: { nom: "asc" } }],
  });
  return liens.map((l) => ({
    ...l,
    contact: { ...l.contact, autresClients: l.contact.clients.map((c) => c.client) },
  }));
}
export type ContactDuClient = Awaited<ReturnType<typeof chargerContactsClient>>[number];

/**
 * Contacts existants visibles (liés à un client que l'utilisateur voit), pour
 * les lier à un autre client ; ceux déjà liés au client sont exclus.
 */
export async function rechercherContacts(db: DbContextuel, clientId: string, terme: string) {
  const t = terme.trim();
  if (t.length < 2) {
    return [];
  }
  const contacts = await db.contact.findMany({
    where: {
      clients: { none: { clientId } },
      OR: [
        { nom: { contains: t, mode: "insensitive" } },
        { prenom: { contains: t, mode: "insensitive" } },
        { email: { contains: t, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      nom: true,
      prenom: true,
      fonction: true,
      email: true,
      clients: { select: { client: { select: { nom: true } } }, take: 3 },
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    take: 20,
  });
  return contacts.map((c) => ({ ...c, clients: c.clients.map((l) => l.client.nom) }));
}
export type ContactTrouve = Awaited<ReturnType<typeof rechercherContacts>>[number];
