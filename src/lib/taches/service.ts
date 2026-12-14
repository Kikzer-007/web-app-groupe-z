import "server-only";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbContextuel, type Prisma } from "@/lib/db";
import {
  LIBELLES_STATUT_TACHE,
  STATUTS_OUVERTS,
  transitionTacheAutorisee,
  type SaisieActivite,
  type SaisieChangementStatut,
  type SaisieTache,
} from "./regles";

/**
 * Activités et tâches sous RLS. Les politiques appliquent le cloisonnement par
 * entité (une ligne d'entité n'est visible que par cette entité) et la
 * permission (`activite.gerer`, `tache.gerer`) ; les triggers journalisent.
 */

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

/** L'entité choisie doit être une des entités de l'auteur (vide : groupe). */
function entiteAutorisee(utilisateur: UtilisateurConnecte, code: EntiteCode | undefined) {
  return code === undefined || utilisateur.entites.includes(code);
}

export async function creerActivite(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieActivite,
): Promise<Resultat> {
  if (!entiteAutorisee(utilisateur, saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  return transactionPour(utilisateur.contexte, async (tx) => {
    const client = await tx.client.findUnique({
      where: { id: saisie.clientId },
      select: { id: true, statut: true },
    });
    if (!client || client.statut === "efface") {
      return { ok: false, erreur: "Client introuvable." };
    }
    const entite = saisie.entite
      ? await tx.entite.findUnique({ where: { code: saisie.entite }, select: { id: true } })
      : null;
    const cree = await tx.activite.create({
      data: {
        clientId: client.id,
        entiteId: entite?.id ?? null,
        type: saisie.type,
        titre: saisie.titre,
        contenu: saisie.contenu ?? null,
        date: saisie.date ?? new Date(),
        auteurId: utilisateur.id,
      },
      select: { id: true },
    });
    return { ok: true, id: cree.id };
  });
}

export async function creerTache(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieTache,
): Promise<Resultat> {
  if (!entiteAutorisee(utilisateur, saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  return transactionPour(utilisateur.contexte, async (tx) => {
    let clientId: string | null = null;
    if (saisie.clientId || saisie.clientNumero) {
      const client = await tx.client.findFirst({
        where: saisie.clientId ? { id: saisie.clientId } : { numeroGroupe: saisie.clientNumero },
        select: { id: true, statut: true },
      });
      if (!client || client.statut === "efface") {
        return {
          ok: false,
          erreur: saisie.clientNumero
            ? `Aucun client visible sous le numéro ${saisie.clientNumero}.`
            : "Client introuvable.",
        };
      }
      clientId = client.id;
    }
    const responsableId = saisie.responsableId ?? utilisateur.id;
    if (responsableId !== utilisateur.id) {
      const responsable = await tx.utilisateur.findFirst({
        where: { id: responsableId, ...PEUT_GERER_TACHES },
        select: { id: true },
      });
      if (!responsable) {
        return { ok: false, erreur: "Responsable introuvable ou inactif." };
      }
    }
    const entite = saisie.entite
      ? await tx.entite.findUnique({ where: { code: saisie.entite }, select: { id: true } })
      : null;
    const cree = await tx.tache.create({
      data: {
        clientId,
        entiteId: entite?.id ?? null,
        titre: saisie.titre,
        description: saisie.description ?? null,
        echeance: saisie.echeance ?? null,
        priorite: saisie.priorite,
        responsableId,
        creeParId: utilisateur.id,
      },
      select: { id: true },
    });
    return { ok: true, id: cree.id };
  });
}

export async function changerStatutTache(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieChangementStatut,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const tache = await tx.tache.findUnique({
      where: { id: saisie.tacheId },
      select: { id: true, statut: true },
    });
    if (!tache) {
      return { ok: false, erreur: "Tâche introuvable." };
    }
    if (!transitionTacheAutorisee(tache.statut, saisie.statut)) {
      return {
        ok: false,
        erreur: `Une tâche « ${LIBELLES_STATUT_TACHE[tache.statut]} » ne peut pas passer à « ${LIBELLES_STATUT_TACHE[saisie.statut]} ».`,
      };
    }
    await tx.tache.update({
      where: { id: tache.id },
      data: {
        statut: saisie.statut,
        termineeLe: saisie.statut === "terminee" ? new Date() : null,
      },
    });
    return { ok: true, id: tache.id };
  });
}

const INCLUSION_TACHE = {
  client: { select: { id: true, numeroGroupe: true, nom: true } },
  entite: { select: { code: true } },
  responsable: { select: { id: true, prenom: true, nom: true } },
  creePar: { select: { id: true, prenom: true, nom: true } },
  declenchement: { select: { regle: { select: { code: true, libelle: true } } } },
} as const;

/** Tâches de « Mes tâches » : les miennes (ouvertes), celles que j'ai confiées, les closes récentes. */
export async function chargerMesTaches(db: DbContextuel, utilisateurId: string) {
  const [miennes, confiees, closes] = await Promise.all([
    db.tache.findMany({
      where: { responsableId: utilisateurId, statut: { in: [...STATUTS_OUVERTS] } },
      include: INCLUSION_TACHE,
      take: 200,
    }),
    db.tache.findMany({
      where: {
        creeParId: utilisateurId,
        responsableId: { not: utilisateurId },
        statut: { in: [...STATUTS_OUVERTS] },
      },
      include: INCLUSION_TACHE,
      take: 200,
    }),
    db.tache.findMany({
      where: {
        OR: [{ responsableId: utilisateurId }, { creeParId: utilisateurId }],
        statut: { in: ["terminee", "annulee"] },
      },
      include: INCLUSION_TACHE,
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
  ]);
  return { miennes, confiees, closes };
}

type TacheBrute = Awaited<ReturnType<typeof chargerMesTaches>>["miennes"][number];
/** Les relations vers un collaborateur peuvent être nulles à l'exécution (RLS), malgré le type Prisma. */
export type TacheChargee = Omit<TacheBrute, "responsable" | "creePar"> & {
  responsable: TacheBrute["responsable"] | null;
  creePar: TacheBrute["creePar"] | null;
};

/** Tâches d'un client, ouvertes d'abord (RLS : entité visible ou tâche groupe). */
export async function chargerTachesClient(db: DbContextuel, clientId: string) {
  return db.tache.findMany({
    where: { clientId },
    include: INCLUSION_TACHE,
    orderBy: [{ statut: "asc" }, { echeance: "asc" }],
    take: 200,
  });
}

/**
 * Responsable possible d'une tâche : compte actif qui détient `tache.gerer`
 * (par un rôle actif ou un octroi) sans restriction individuelle. Décidé par
 * permission, jamais par nom de rôle (lot 0, étape 0.3).
 */
const PEUT_GERER_TACHES = {
  actif: true,
  AND: [
    {
      OR: [
        {
          roles: {
            some: { role: { actif: true, permissions: { some: { permission: "tache.gerer" } } } },
          },
        },
        { permissions: { some: { permission: "tache.gerer", effet: "octroi" as const } } },
      ],
    },
    { permissions: { none: { permission: "tache.gerer", effet: "restriction" as const } } },
  ],
} satisfies Prisma.UtilisateurWhereInput;

/** Collaborateurs actifs visibles (même entité, ou tous pour la direction) : responsables possibles. */
export async function chargerCollaborateurs(db: DbContextuel) {
  return db.utilisateur.findMany({
    where: PEUT_GERER_TACHES,
    select: { id: true, prenom: true, nom: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
}
