import "server-only";
import type { DbContextuel } from "@/lib/db";

/**
 * Chargement de la fiche client groupe. Tout passe par le client contextuel :
 * la base ne renvoie que ce que l'appelant peut lire (affectations, activités,
 * documents, journal filtrés par RLS).
 */

export async function chargerFiche(db: DbContextuel, id: string) {
  const client = await db.client.findUnique({
    where: { id },
    include: {
      entites: { include: { entite: { select: { code: true } } }, orderBy: { createdAt: "asc" } },
      affectations: {
        include: {
          entite: { select: { code: true } },
          utilisateur: { select: { id: true, prenom: true, nom: true } },
        },
      },
      identifiantsExternes: {
        include: { entite: { select: { code: true } } },
        orderBy: [{ systeme: "asc" }, { identifiant: "asc" }],
      },
      liensSource: {
        include: { cible: { select: { id: true, numeroGroupe: true, nom: true, statut: true } } },
        orderBy: { createdAt: "asc" },
      },
      liensCible: {
        include: { source: { select: { id: true, numeroGroupe: true, nom: true, statut: true } } },
        orderBy: { createdAt: "asc" },
      },
      consentements: {
        include: {
          texte: { select: { code: true, version: true, titre: true } },
          enregistrePar: { select: { prenom: true, nom: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      creePar: { select: { prenom: true, nom: true } },
    },
  });
  return client;
}

export type FicheClient = NonNullable<Awaited<ReturnType<typeof chargerFiche>>>;

export async function chargerHistorique(db: DbContextuel, clientId: string) {
  const [activites, journal] = await Promise.all([
    db.activite.findMany({
      where: { clientId },
      include: {
        auteur: { select: { prenom: true, nom: true } },
        entite: { select: { code: true } },
      },
      orderBy: { date: "desc" },
      take: 100,
    }),
    db.journalAudit.findMany({
      where: { clientId, action: { in: ["creation", "modification", "suppression"] } },
      select: {
        id: true,
        horodatage: true,
        action: true,
        ressource: true,
        acteurType: true,
        acteurLibelle: true,
        utilisateur: { select: { prenom: true, nom: true } },
        entite: { select: { code: true } },
      },
      orderBy: { horodatage: "desc" },
      take: 100,
    }),
  ]);
  return { activites, journal };
}

export async function chargerDocuments(db: DbContextuel, clientId: string) {
  return db.document.findMany({
    where: { clientId, supprimeLe: null },
    include: {
      entite: { select: { code: true } },
      deposePar: { select: { prenom: true, nom: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}
