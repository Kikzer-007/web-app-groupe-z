import "server-only";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type ContexteAcces, type DbTransaction, type Prisma } from "@/lib/db";
import {
  messageProspect,
  STATUTS_PROSPECT_OUVERTS,
  type FiltresProspects,
  type SaisieOpportuniteProspect,
  type SaisieProspect,
} from "./regles";

/**
 * Prospects (FMS lot 5, étape 5.3), sous RLS : visibles dans ses entités, ou
 * pour leur responsable. La conversion passe par l'ouverture du client
 * (`ouvrirClient`, `app_convertir_prospect`) ; l'effacement et la purge à
 * 24 mois par `app_effacer_prospect` et `app_purger_prospects`.
 */

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

const echec = (erreur: unknown, defaut: string): Resultat => ({
  ok: false,
  erreur: messageProspect(erreur) ?? defaut,
});

function entiteAutorisee(utilisateur: UtilisateurConnecte, code: EntiteCode) {
  return utilisateur.entites.includes(code);
}

/** Responsable possible : compte actif qui détient `prospect.gerer`, jamais décidé par nom de rôle. */
const PEUT_SUIVRE_PROSPECTS = {
  actif: true,
  AND: [
    {
      OR: [
        {
          roles: {
            some: {
              role: { actif: true, permissions: { some: { permission: "prospect.gerer" } } },
            },
          },
        },
        { permissions: { some: { permission: "prospect.gerer", effet: "octroi" as const } } },
      ],
    },
    { permissions: { none: { permission: "prospect.gerer", effet: "restriction" as const } } },
  ],
} satisfies Prisma.UtilisateurWhereInput;

export async function chargerResponsablesProspect(tx: DbTransaction) {
  return tx.utilisateur.findMany({
    where: PEUT_SUIVRE_PROSPECTS,
    select: { id: true, prenom: true, nom: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
}

export async function chargerOrigines(tx: DbTransaction) {
  return tx.origineProspect.findMany({
    where: { actif: true },
    orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
    select: { id: true, code: true, libelle: true },
  });
}

// --- Lecture -------------------------------------------------------------------------------------

export const SELECTION_PROSPECT = {
  id: true,
  type: true,
  nom: true,
  contact: true,
  email: true,
  telephone: true,
  localite: true,
  statut: true,
  prochaineAction: true,
  prochaineActionLe: true,
  recommandePar: true,
  numeroReserve: true,
  createdAt: true,
  derniereActiviteLe: true,
  convertiLe: true,
  motifSansSuite: true,
  entite: { select: { code: true } },
  origine: { select: { libelle: true } },
  responsable: { select: { id: true, prenom: true, nom: true } },
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  _count: { select: { opportunites: true } },
} as const satisfies Prisma.ProspectSelect;

/**
 * Liste : « mes prospects » (dont je suis responsable) ou tous ceux que la RLS
 * laisse voir. En cours : prochaine action la plus proche d'abord, donc les
 * retards en tête, puis les plus anciens.
 */
export async function chargerProspects(
  tx: DbTransaction,
  utilisateurId: string,
  f: FiltresProspects,
  plafond: number,
) {
  const where: Prisma.ProspectWhereInput = {
    ...(f.vue === "mes" ? { responsableId: utilisateurId } : {}),
    ...(f.etat === "ouverts"
      ? { statut: { in: [...STATUTS_PROSPECT_OUVERTS] } }
      : f.etat === "convertis"
        ? { statut: "converti" as const }
        : f.etat === "sans_suite"
          ? { statut: "sans_suite" as const }
          : {}),
    ...(f.entite ? { entite: { code: f.entite } } : {}),
    ...(f.origine ? { origineId: f.origine } : {}),
  };
  return tx.prospect.findMany({
    where,
    orderBy: [
      { prochaineActionLe: { sort: "asc", nulls: "last" } },
      { createdAt: "asc" },
      { id: "asc" },
    ],
    take: plafond,
    select: SELECTION_PROSPECT,
  });
}

export async function chargerProspect(tx: DbTransaction, id: string) {
  return tx.prospect.findUnique({
    where: { id },
    select: {
      ...SELECTION_PROSPECT,
      prenom: true,
      nomFamille: true,
      raisonSociale: true,
      notes: true,
      origineId: true,
      responsableId: true,
      creePar: { select: { prenom: true, nom: true } },
      opportunites: {
        orderBy: [{ createdAt: "asc" }],
        select: {
          id: true,
          titre: true,
          service: true,
          statut: true,
          montantEstime: true,
          entite: { select: { code: true } },
          // Offres de l'opportunité (étape 5.4).
          offres: {
            orderBy: { createdAt: "asc" },
            select: { id: true, numero: true, statut: true },
          },
        },
      },
    },
  });
}

/** Valeurs du formulaire d'ouverture préremplies depuis le prospect (conversion). */
export async function chargerProspectPourOuverture(tx: DbTransaction, id: string) {
  const p = await tx.prospect.findFirst({
    where: { id, statut: { not: "converti" } },
    select: {
      id: true,
      type: true,
      nom: true,
      prenom: true,
      nomFamille: true,
      raisonSociale: true,
      email: true,
      telephone: true,
      localite: true,
      notes: true,
      contact: true,
      numeroReserve: true,
      entite: { select: { code: true } },
      opportunites: { select: { service: true, entite: { select: { code: true } } } },
    },
  });
  if (!p) return null;
  const valeurs: Record<string, string> = { type: p.type, pays: "CH", langue: "fr" };
  for (const [cle, v] of [
    ["prenom", p.prenom],
    ["nomFamille", p.nomFamille],
    ["raisonSociale", p.raisonSociale],
    ["email", p.email],
    ["telephone", p.telephone],
    ["localite", p.localite],
    [
      "remarques",
      [p.contact ? `Contact : ${p.contact}` : null, p.notes].filter(Boolean).join("\n"),
    ],
  ] as const) {
    if (v) valeurs[cle] = v;
  }
  // Services souhaités : ceux des opportunités, par entité.
  const services: Partial<Record<EntiteCode, string[]>> = { [p.entite.code]: [] };
  for (const o of p.opportunites) {
    const liste = (services[o.entite.code] ??= []);
    if (!liste.includes(o.service)) liste.push(o.service);
  }
  return {
    prospectId: p.id,
    nom: p.nom,
    numeroReserve: p.numeroReserve,
    valeurs,
    services,
  };
}

// --- Écriture ------------------------------------------------------------------------------------

function donnees(saisie: SaisieProspect, entiteId: string) {
  return {
    type: saisie.type,
    prenom: saisie.type === "personne" ? (saisie.prenom ?? null) : null,
    nomFamille: saisie.type === "personne" ? (saisie.nomFamille ?? null) : null,
    raisonSociale: saisie.type === "societe" ? (saisie.raisonSociale ?? null) : null,
    contact: saisie.contact ?? null,
    email: saisie.email ?? null,
    telephone: saisie.telephone ?? null,
    localite: saisie.localite ?? null,
    entiteId,
    origineId: saisie.origineId,
    recommandePar: saisie.recommandePar ?? null,
    prochaineAction: saisie.prochaineAction ?? null,
    prochaineActionLe: saisie.prochaineActionLe ?? null,
    notes: saisie.notes ?? null,
  };
}

/** Création (« Nouveau prospect ») ou modification de la fiche. */
export async function enregistrerProspect(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieProspect,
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
      const data = { ...donnees(saisie, entite.id), nom: "" };
      if (!saisie.prospectId) {
        const cree = await tx.prospect.create({
          data: { ...data, responsableId: saisie.responsableId ?? utilisateur.id },
          select: { id: true },
        });
        return { ok: true as const, id: cree.id };
      }
      const n = await tx.prospect.updateMany({
        where: { id: saisie.prospectId, statut: { not: "converti" } },
        data: { ...data, ...(saisie.responsableId ? { responsableId: saisie.responsableId } : {}) },
      });
      return n.count === 1
        ? { ok: true as const, id: saisie.prospectId }
        : { ok: false as const, erreur: "Vous ne pouvez pas modifier ce prospect." };
    });
  } catch (erreur) {
    return echec(erreur, "Le prospect n'a pas pu être enregistré.");
  }
}

/** « Sans suite », avec le motif ; « Reprendre le contact » le rouvre. */
export async function changerSuiteProspect(
  utilisateur: UtilisateurConnecte,
  prospectId: string,
  motif: string | null,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.prospect.updateMany({
        where: {
          id: prospectId,
          statut: motif ? { in: [...STATUTS_PROSPECT_OUVERTS] } : "sans_suite",
        },
        data: motif
          ? { statut: "sans_suite", motifSansSuite: motif, prochaineActionLe: null }
          : { statut: "en_contact", motifSansSuite: null },
      });
      return n.count === 1
        ? { ok: true as const, id: prospectId }
        : { ok: false as const, erreur: "Ce prospect ne peut pas changer de suite." };
    });
  } catch (erreur) {
    return echec(erreur, "Le prospect n'a pas pu être enregistré.");
  }
}

/**
 * « Nouvelle opportunité » depuis la fiche : pour une de mes entités. Le
 * responsable est celui du prospect s'il suit la même entité, sinon moi. Un
 * prospect « nouveau » passe « en contact ».
 */
export async function creerOpportuniteProspect(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieOpportuniteProspect,
): Promise<Resultat> {
  if (!utilisateur.permissions.includes("opportunite.gerer")) {
    return { ok: false, erreur: "Vous ne pouvez pas créer d'opportunité." };
  }
  if (!entiteAutorisee(utilisateur, saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const p = await tx.prospect.findUnique({
        where: { id: saisie.prospectId },
        select: { id: true, statut: true, responsableId: true, entite: { select: { code: true } } },
      });
      if (!p) return { ok: false as const, erreur: "Prospect introuvable." };
      const entite = await tx.entite.findUniqueOrThrow({
        where: { code: saisie.entite },
        select: { id: true },
      });
      const cree = await tx.opportunite.create({
        data: {
          prospectId: p.id,
          entiteId: entite.id,
          service: saisie.service,
          titre: saisie.titre,
          montantEstime: saisie.montantEstime ?? null,
          echeanceSuivi: saisie.echeanceSuivi ?? null,
          origine: "manuelle",
          responsableId: p.entite.code === saisie.entite ? p.responsableId : utilisateur.id,
        },
        select: { id: true },
      });
      if (p.statut === "nouveau") {
        await tx.prospect.update({ where: { id: p.id }, data: { statut: "en_contact" } });
      }
      return { ok: true as const, id: cree.id };
    });
  } catch (erreur) {
    return echec(erreur, "L'opportunité n'a pas pu être créée.");
  }
}

// --- nLPD ---------------------------------------------------------------------------------------

/** Administration → nLPD : retrouver un prospect par son nom ou son e-mail. */
export async function rechercherProspects(tx: DbTransaction, texte: string) {
  return tx.prospect.findMany({
    where: {
      OR: [
        { nom: { contains: texte, mode: "insensitive" } },
        { email: { contains: texte, mode: "insensitive" } },
      ],
    },
    orderBy: [{ nom: "asc" }],
    take: 20,
    select: {
      id: true,
      nom: true,
      email: true,
      statut: true,
      createdAt: true,
      entite: { select: { code: true } },
    },
  });
}

/** Données du prospect, pour son droit d'accès (export JSON depuis la fiche). */
export async function exporterProspect(tx: DbTransaction, id: string) {
  return tx.prospect.findUnique({
    where: { id },
    select: {
      type: true,
      prenom: true,
      nomFamille: true,
      raisonSociale: true,
      contact: true,
      email: true,
      telephone: true,
      localite: true,
      recommandePar: true,
      prochaineAction: true,
      prochaineActionLe: true,
      notes: true,
      statut: true,
      motifSansSuite: true,
      createdAt: true,
      derniereActiviteLe: true,
      entite: { select: { nom: true } },
      origine: { select: { libelle: true } },
      responsable: { select: { prenom: true, nom: true } },
      opportunites: {
        select: {
          titre: true,
          service: true,
          statut: true,
          createdAt: true,
          offres: {
            select: {
              numero: true,
              statut: true,
              dateOffre: true,
              montantTotal: true,
              introduction: true,
              lignes: {
                select: { libelle: true, quantite: true, prixUnitaire: true, montant: true },
              },
            },
          },
        },
      },
    },
  });
}

/** Effacement sur demande (`nlpd.effacer`) : prospect, opportunités, contenu du journal. */
export async function effacerProspect(
  utilisateur: UtilisateurConnecte,
  prospectId: string,
): Promise<Resultat> {
  if (!utilisateur.permissions.includes("nlpd.effacer")) {
    return { ok: false, erreur: "L'effacement demande la permission nLPD." };
  }
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const p = await tx.prospect.findUnique({
        where: { id: prospectId },
        select: { statut: true },
      });
      if (!p) return { ok: false as const, erreur: "Prospect introuvable." };
      if (p.statut === "converti") {
        return {
          ok: false as const,
          erreur: "Un prospect converti suit les règles du client : effacez le client.",
        };
      }
      await tx.$queryRaw`SELECT app_effacer_prospect(${prospectId}) AS lignes`;
      return { ok: true as const, id: prospectId };
    });
  } catch (erreur) {
    return echec(erreur, "Le prospect n'a pas pu être effacé.");
  }
}

export const ACTEUR_CONSERVATION = "conservation";

/** Tâche quotidienne : efface les prospects non convertis inactifs depuis 24 mois (L5-7). */
export async function purgerProspects(
  options: { requete?: ContexteAcces["requete"] } = {},
): Promise<{ prospects: number }> {
  const contexte: ContexteAcces = {
    type: "systeme",
    libelle: ACTEUR_CONSERVATION,
    requete: options.requete,
  };
  const [ligne] = await transactionPour(
    contexte,
    (tx) => tx.$queryRaw<{ n: number }[]>`SELECT app_purger_prospects() AS n`,
  );
  return { prospects: Number(ligne?.n ?? 0) };
}
