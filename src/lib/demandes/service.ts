import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbTransaction, type Prisma } from "@/lib/db";
import type { EntiteCode } from "@/generated/prisma/enums";
import {
  messageDemande,
  STATUTS_DEMANDE_OUVERTS,
  type FiltresDemandes,
  type SaisieCategorie,
  type SaisieModificationDemande,
  type SaisieNouvelleDemande,
} from "./regles";

function entiteAutorisee(utilisateur: UtilisateurConnecte, code: EntiteCode) {
  return utilisateur.entites.includes(code);
}

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

const echec = (erreur: unknown, defaut: string): Resultat => ({
  ok: false,
  erreur: messageDemande(erreur) ?? defaut,
});

/**
 * Responsable possible d'une demande : compte actif qui détient
 * `demande.saisir` (rôle actif ou octroi), sans restriction individuelle.
 * Décidé par permission, jamais par nom de rôle.
 */
export const PEUT_SAISIR_DEMANDES = {
  actif: true,
  AND: [
    {
      OR: [
        {
          roles: {
            some: {
              role: { actif: true, permissions: { some: { permission: "demande.saisir" } } },
            },
          },
        },
        { permissions: { some: { permission: "demande.saisir", effet: "octroi" as const } } },
      ],
    },
    { permissions: { none: { permission: "demande.saisir", effet: "restriction" as const } } },
  ],
} satisfies Prisma.UtilisateurWhereInput;

export async function chargerResponsablesDemande(tx: DbTransaction) {
  return tx.utilisateur.findMany({
    where: PEUT_SAISIR_DEMANDES,
    select: { id: true, prenom: true, nom: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
}

/**
 * Catégories des entités de l'utilisateur (actives seules pour la saisie),
 * par entité puis ordre. Toutes sont lisibles en base : on ne propose que
 * celles où il peut saisir.
 */
export async function chargerCategories(
  tx: DbTransaction,
  utilisateur: Pick<UtilisateurConnecte, "entites">,
  activesSeules: boolean,
) {
  return tx.categorieDemande.findMany({
    where: {
      entite: { code: { in: [...utilisateur.entites] } },
      ...(activesSeules ? { actif: true } : {}),
    },
    orderBy: [{ entite: { code: "asc" } }, { ordre: "asc" }, { libelle: "asc" }],
    select: {
      id: true,
      libelle: true,
      delaiJours: true,
      ordre: true,
      actif: true,
      entite: { select: { code: true } },
      _count: { select: { demandes: true } },
    },
  });
}

// --- Saisie ----------------------------------------------------------------------------------

export async function creerDemande(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieNouvelleDemande,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      if (!saisie.clientId && !saisie.clientNumero) {
        return { ok: false as const, erreur: "Indiquez le client." };
      }
      const client = await tx.client.findFirst({
        where: saisie.clientId ? { id: saisie.clientId } : { numeroGroupe: saisie.clientNumero },
        select: { id: true, statut: true },
      });
      if (!client || client.statut === "efface") {
        return {
          ok: false as const,
          erreur: saisie.clientNumero
            ? `Aucun client visible sous le numéro ${saisie.clientNumero}.`
            : "Client introuvable.",
        };
      }
      const categorie = await tx.categorieDemande.findFirst({
        where: { id: saisie.categorieId, actif: true },
        select: { entiteId: true, delaiJours: true, entite: { select: { code: true } } },
      });
      if (!categorie) {
        return { ok: false as const, erreur: "Choisissez une catégorie active." };
      }
      if (!entiteAutorisee(utilisateur, categorie.entite.code)) {
        return { ok: false as const, erreur: "Vous n'avez pas accès à cette entité." };
      }
      const recueLe = saisie.recueLe ?? (await aujourdhuiBase(tx));
      const echeance =
        saisie.echeance ?? (await ajouterJoursOuvrables(tx, recueLe, categorie.delaiJours));
      const cree = await tx.demandeClient.create({
        data: {
          clientId: client.id,
          // L'entité suit la catégorie (en base) ; renseignée ici pour la RLS d'insertion.
          entiteId: categorie.entiteId,
          categorieId: saisie.categorieId,
          objet: saisie.objet,
          detail: saisie.detail ?? null,
          canal: saisie.canal,
          recueLe,
          echeance,
          responsableId: saisie.responsableId ?? utilisateur.id,
          priorite: saisie.priorite,
        },
        select: { id: true },
      });
      return { ok: true as const, id: cree.id };
    });
  } catch (erreur) {
    return echec(erreur, "La demande n'a pas pu être enregistrée.");
  }
}

async function aujourdhuiBase(tx: DbTransaction): Promise<Date> {
  const [l] = await tx.$queryRaw<{ d: Date }[]>`SELECT current_date AS d`;
  return l!.d;
}

/** Jours ouvrables (fériés compris), calculés en base comme pour les tâches. */
async function ajouterJoursOuvrables(tx: DbTransaction, depart: Date, jours: number) {
  const [l] = await tx.$queryRaw<{ d: Date }[]>`
    SELECT app_ajouter_jours_ouvrables(${depart}::date, ${jours}::int) AS d`;
  return l!.d;
}

export async function modifierDemande(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieModificationDemande,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const actuelle = await tx.demandeClient.findUnique({
        where: { id: saisie.demandeId },
        select: { categorieId: true, entiteId: true },
      });
      if (!actuelle) return { ok: false as const, erreur: "Demande introuvable." };
      let entiteId = actuelle.entiteId;
      if (saisie.categorieId !== actuelle.categorieId) {
        const c = await tx.categorieDemande.findFirst({
          where: { id: saisie.categorieId, actif: true },
          select: { entiteId: true, entite: { select: { code: true } } },
        });
        if (!c) return { ok: false as const, erreur: "Choisissez une catégorie active." };
        if (!entiteAutorisee(utilisateur, c.entite.code)) {
          return { ok: false as const, erreur: "Vous n'avez pas accès à cette entité." };
        }
        entiteId = c.entiteId;
      }
      const n = await tx.demandeClient.updateMany({
        where: { id: saisie.demandeId },
        data: {
          categorieId: saisie.categorieId,
          entiteId,
          objet: saisie.objet,
          detail: saisie.detail ?? null,
          canal: saisie.canal,
          responsableId: saisie.responsableId,
          priorite: saisie.priorite,
          echeance: saisie.echeance,
          statut: saisie.statut,
          reponse: saisie.reponse ?? null,
        },
      });
      return n.count === 1
        ? { ok: true as const, id: saisie.demandeId }
        : { ok: false as const, erreur: "Vous ne pouvez pas modifier cette demande." };
    });
  } catch (erreur) {
    return echec(erreur, "La demande n'a pas pu être enregistrée.");
  }
}

/**
 * « Créer la tâche » : le travail qu'une demande déclenche, lié (plan § 6).
 * Même client, entité et mandat ; le responsable et l'échéance de la demande.
 * Il faut aussi `tache.gerer`. La demande passe « en cours ».
 */
export async function creerTacheDemande(
  utilisateur: UtilisateurConnecte,
  demandeId: string,
): Promise<Resultat> {
  if (!utilisateur.permissions.includes("tache.gerer")) {
    return { ok: false, erreur: "Vous ne pouvez pas créer de tâche." };
  }
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const d = await tx.demandeClient.findUnique({
        where: { id: demandeId },
        select: {
          id: true,
          tacheId: true,
          statut: true,
          objet: true,
          detail: true,
          clientId: true,
          entiteId: true,
          mandatId: true,
          responsableId: true,
          priorite: true,
          echeance: true,
          categorie: { select: { libelle: true } },
        },
      });
      if (!d) return { ok: false as const, erreur: "Demande introuvable." };
      if (d.tacheId) return { ok: false as const, erreur: "Cette demande a déjà sa tâche." };
      if (!STATUTS_DEMANDE_OUVERTS.includes(d.statut)) {
        return { ok: false as const, erreur: "Cette demande est close." };
      }
      const tache = await tx.tache.create({
        data: {
          titre: d.objet,
          description: [`Demande du client (${d.categorie.libelle}).`, d.detail]
            .filter(Boolean)
            .join("\n\n"),
          clientId: d.clientId,
          entiteId: d.entiteId,
          mandatId: d.mandatId,
          responsableId: d.responsableId,
          creeParId: utilisateur.id,
          priorite: d.priorite,
          echeance: d.echeance,
        },
        select: { id: true },
      });
      await tx.demandeClient.update({
        where: { id: d.id },
        data: {
          tacheId: tache.id,
          statut: d.statut === "nouvelle" ? "en_cours" : d.statut,
        },
      });
      return { ok: true as const, id: tache.id };
    });
  } catch (erreur) {
    return echec(erreur, "La tâche n'a pas pu être créée.");
  }
}

// --- Lecture -------------------------------------------------------------------------------

export const SELECTION_DEMANDE = {
  id: true,
  objet: true,
  canal: true,
  statut: true,
  priorite: true,
  recueLe: true,
  echeance: true,
  reponduLe: true,
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  mandat: { select: { id: true, numero: true } },
  categorie: { select: { libelle: true } },
  entite: { select: { code: true } },
  responsable: { select: { id: true, prenom: true, nom: true } },
  tache: { select: { id: true, statut: true } },
} as const satisfies Prisma.DemandeClientSelect;

/**
 * Liste des demandes (et export) : « mes demandes » (attribuées à moi) ou
 * toutes celles que la RLS laisse voir. Ouvertes : échéance la plus proche
 * d'abord, donc les retards en tête.
 */
export async function chargerDemandes(
  tx: DbTransaction,
  utilisateurId: string,
  f: FiltresDemandes,
  aujourdhui: Date,
  plafond: number,
) {
  const where: Prisma.DemandeClientWhereInput = {
    ...(f.vue === "mes" ? { responsableId: utilisateurId } : {}),
    ...(f.etat === "ouvertes"
      ? { statut: { in: [...STATUTS_DEMANDE_OUVERTS] } }
      : f.etat === "closes"
        ? { statut: { notIn: [...STATUTS_DEMANDE_OUVERTS] } }
        : {}),
    ...(f.categorie ? { categorieId: f.categorie } : {}),
    ...(f.retard
      ? { statut: { in: [...STATUTS_DEMANDE_OUVERTS] }, echeance: { lt: aujourdhui } }
      : {}),
  };
  return tx.demandeClient.findMany({
    where,
    orderBy:
      f.etat === "closes"
        ? [{ reponduLe: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }]
        : [{ echeance: "asc" }, { recueLe: "asc" }, { id: "asc" }],
    take: plafond,
    select: SELECTION_DEMANDE,
  });
}

/** Demandes d'un client ou d'un mandat (onglets), les ouvertes d'abord. */
export async function chargerDemandesDe(
  tx: DbTransaction,
  cible: { clientId: string } | { mandatId: string },
) {
  const lignes = await tx.demandeClient.findMany({
    where: cible,
    orderBy: [{ echeance: "asc" }, { id: "asc" }],
    take: 200,
    select: SELECTION_DEMANDE,
  });
  const ouverte = (s: (typeof lignes)[number]["statut"]) => STATUTS_DEMANDE_OUVERTS.includes(s);
  return [...lignes.filter((l) => ouverte(l.statut)), ...lignes.filter((l) => !ouverte(l.statut))];
}

export async function chargerDemande(tx: DbTransaction, id: string) {
  return tx.demandeClient.findUnique({
    where: { id },
    select: {
      ...SELECTION_DEMANDE,
      detail: true,
      reponse: true,
      createdAt: true,
      categorieId: true,
      responsableId: true,
      creePar: { select: { prenom: true, nom: true } },
      tache: { select: { id: true, titre: true, statut: true } },
    },
  });
}

/** Carte d'accueil : mes demandes en retard (vide : pas de carte). */
export async function chargerMesDemandesEnRetard(
  tx: DbTransaction,
  utilisateurId: string,
  aujourdhui: Date,
) {
  return tx.demandeClient.findMany({
    where: {
      responsableId: utilisateurId,
      statut: { in: [...STATUTS_DEMANDE_OUVERTS] },
      echeance: { lt: aujourdhui },
    },
    orderBy: [{ echeance: "asc" }, { id: "asc" }],
    take: 5,
    select: SELECTION_DEMANDE,
  });
}

// --- Catégories (demande.parametrer, RLS) ------------------------------------------------------

export async function enregistrerCategorie(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieCategorie,
): Promise<Resultat> {
  if (!entiteAutorisee(utilisateur, saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const entite = await tx.entite.findUniqueOrThrow({
        where: { code: saisie.entite },
        select: { id: true },
      });
      const data = {
        entiteId: entite.id,
        libelle: saisie.libelle,
        delaiJours: saisie.delaiJours,
        ordre: saisie.ordre,
        actif: saisie.actif,
      };
      const ligne = saisie.categorieId
        ? await tx.categorieDemande.update({
            where: { id: saisie.categorieId },
            data,
            select: { id: true },
          })
        : await tx.categorieDemande.create({ data, select: { id: true } });
      return { ok: true as const, id: ligne.id };
    });
  } catch (erreur) {
    const t = erreur instanceof Error ? erreur.message : "";
    return {
      ok: false,
      erreur: /unique|P2002/i.test(t)
        ? "Une catégorie de cette entité porte déjà ce libellé."
        : "La catégorie n'a pas pu être enregistrée.",
    };
  }
}
