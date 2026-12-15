import "server-only";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { DbContextuel } from "@/lib/db";

/**
 * Lecture des mandats (FMS lot 1, étape 1.3). Tout passe par le client
 * contextuel : la base ne renvoie que les mandats du périmètre « mandats »
 * de l'appelant (RLS), et le journal selon ses droits sur le journal.
 */

export async function chargerMandat(db: DbContextuel, id: string) {
  return db.mandat.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, numeroGroupe: true, nom: true, statut: true } },
      entite: { select: { id: true, code: true } },
      creePar: { select: { prenom: true, nom: true } },
      modifiePar: { select: { prenom: true, nom: true } },
      prestations: {
        include: {
          prestation: { select: { id: true, code: true, libelle: true, ordre: true } },
        },
        orderBy: [{ prestation: { ordre: "asc" } }, { createdAt: "asc" }],
      },
      membres: {
        include: { utilisateur: { select: { id: true, prenom: true, nom: true, actif: true } } },
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      },
    },
  });
}

export type FicheMandat = NonNullable<Awaited<ReturnType<typeof chargerMandat>>>;

/** Journal du mandat, de ses prestations et de son équipe (100 dernières lignes). */
export async function chargerHistoriqueMandat(db: DbContextuel, id: string) {
  return db.journalAudit.findMany({
    where: {
      action: { in: ["creation", "modification", "suppression"] },
      OR: [
        { ressource: "mandat", ressourceId: id },
        {
          ressource: { in: ["mandat_prestation", "mandat_membre"] },
          OR: [
            { apres: { path: ["mandat_id"], equals: id } },
            { avant: { path: ["mandat_id"], equals: id } },
          ],
        },
      ],
    },
    select: {
      id: true,
      horodatage: true,
      action: true,
      ressource: true,
      acteurType: true,
      acteurLibelle: true,
      avant: true,
      apres: true,
      utilisateur: { select: { prenom: true, nom: true } },
    },
    orderBy: { horodatage: "desc" },
    take: 100,
  });
}

/**
 * Mandats d'un client dans une entité, le mandat en cours (ou en préparation)
 * d'abord : résumé de l'onglet de l'entité sur la fiche client.
 */
export async function chargerMandatsClient(db: DbContextuel, clientId: string, entite: EntiteCode) {
  const mandats = await db.mandat.findMany({
    where: { clientId, entite: { code: entite } },
    include: {
      prestations: {
        include: { prestation: { select: { libelle: true, ordre: true } } },
        orderBy: { prestation: { ordre: "asc" } },
      },
      membres: {
        where: { role: "responsable" },
        include: { utilisateur: { select: { prenom: true, nom: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  const ouvert = mandats.find((m) => m.statut !== "termine") ?? null;
  return { ouvert, termines: mandats.filter((m) => m.statut === "termine") };
}

/** Collaborateurs actifs de l'entité, pour composer l'équipe d'un mandat. */
export async function collaborateursEntite(db: DbContextuel, entiteId: string) {
  return db.utilisateur.findMany({
    where: {
      actif: true,
      OR: [
        { roles: { some: { role: { entites: { some: { entiteId } } } } } },
        { entitesAjoutees: { some: { entiteId } } },
      ],
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
}

/** Prestations actives de l'entité, dans l'ordre du référentiel. */
export async function prestationsEntite(db: DbContextuel, entiteId: string) {
  return db.prestation.findMany({
    where: { entiteId, actif: true },
    orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
    select: { id: true, libelle: true },
  });
}
