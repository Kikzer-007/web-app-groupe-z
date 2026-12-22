import "server-only";
import type { EntiteCode, ResultatControle } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbContextuel, type Prisma } from "@/lib/db";
import { etatControle } from "@/lib/qualite/regles";
import {
  LIBELLES_STATUT_TACHE,
  STATUTS_NON_CLOS,
  STATUTS_OUVERTS,
  transitionTacheAutorisee,
  type SaisieActivite,
  type SaisieChangementStatut,
  type SaisieCommentaire,
  type SaisieDependance,
  type SaisieModificationTache,
  type SaisieTache,
} from "./regles";
import {
  JOURS_TERMINEES_TABLEAU,
  porteeEffective,
  type FiltresTaches,
  type VueTaches,
} from "./vues";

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
        dureePrevueMinutes: saisie.dureePrevue ?? null,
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
  try {
    return await changerStatutTacheDansTransaction(utilisateur, saisie);
  } catch (erreur) {
    const message = messageBase(erreur);
    if (message) {
      return { ok: false, erreur: message };
    }
    throw erreur;
  }
}

function changerStatutTacheDansTransaction(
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
    const modifiees = await tx.tache.updateMany({
      where: { id: tache.id },
      data: {
        statut: saisie.statut,
        termineeLe: saisie.statut === "terminee" ? new Date() : null,
      },
    });
    if (modifiees.count === 0) {
      return { ok: false, erreur: "Vous ne pouvez pas modifier cette tâche." };
    }
    return { ok: true, id: tache.id };
  });
}

/**
 * Message d'une règle de la base (trigger `check_violation`) : les messages
 * écrits pour l'utilisateur sont renvoyés tels quels, les autres non.
 */
const MESSAGES_BASE = [
  "Cette dépendance créerait une boucle entre les tâches.",
  "Une tâche terminée ou annulée ne peut plus être bloquée.",
  "Une tâche ne passe « en attente » que si une autre tâche la bloque.",
  // FMS lot 5, étape 5.0 : contrôle à quatre yeux.
  "Cette tâche demande un contrôle validé avant d'être terminée.",
] as const;
function messageBase(erreur: unknown): string | null {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  return MESSAGES_BASE.find((m) => texte.includes(m)) ?? null;
}

/** Fiche d'une tâche : détail, réassignation, durée prévue, délai au déblocage. */
export async function modifierTache(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieModificationTache,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const tache = await tx.tache.findUnique({
      where: { id: saisie.tacheId },
      select: { id: true, responsableId: true },
    });
    if (!tache) {
      return { ok: false, erreur: "Tâche introuvable." };
    }
    if (saisie.responsableId !== tache.responsableId) {
      const responsable = await tx.utilisateur.findFirst({
        where: { id: saisie.responsableId, ...PEUT_GERER_TACHES },
        select: { id: true },
      });
      if (!responsable) {
        return { ok: false, erreur: "Responsable introuvable ou inactif." };
      }
    }
    const modifiees = await tx.tache.updateMany({
      where: { id: tache.id },
      data: {
        titre: saisie.titre,
        description: saisie.description ?? null,
        echeance: saisie.echeance ?? null,
        priorite: saisie.priorite,
        responsableId: saisie.responsableId,
        dureePrevueMinutes: saisie.dureePrevue ?? null,
        delaiDeblocageJours: saisie.delaiDeblocage ?? null,
      },
    });
    if (modifiees.count === 0) {
      return { ok: false, erreur: "Vous ne pouvez pas modifier cette tâche." };
    }
    return { ok: true, id: tache.id };
  });
}

/** « Bloquée par » : la tâche passe en attente tant que l'autre n'est pas terminée (base). */
export async function ajouterDependance(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieDependance,
): Promise<Resultat> {
  if (saisie.tacheId === saisie.bloqueeParId) {
    return { ok: false, erreur: "Une tâche ne peut pas se bloquer elle-même." };
  }
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      // Requêtes successives : une transaction n'utilise qu'une connexion.
      const tache = await tx.tache.findUnique({
        where: { id: saisie.tacheId },
        select: { id: true },
      });
      const bloquante = await tx.tache.findUnique({
        where: { id: saisie.bloqueeParId },
        select: { id: true },
      });
      const existante = await tx.tacheDependance.findFirst({
        where: { tacheId: saisie.tacheId, bloqueeParId: saisie.bloqueeParId },
        select: { id: true },
      });
      if (!tache || !bloquante) {
        return { ok: false, erreur: "Tâche introuvable." };
      }
      if (existante) {
        return { ok: false, erreur: "Cette dépendance existe déjà." };
      }
      const cree = await tx.tacheDependance.create({
        data: { tacheId: tache.id, bloqueeParId: bloquante.id, creeParId: utilisateur.id },
        select: { id: true },
      });
      return { ok: true, id: cree.id };
    });
  } catch (erreur) {
    const message = messageBase(erreur);
    if (message) {
      return { ok: false, erreur: message };
    }
    throw erreur;
  }
}

export async function retirerDependance(
  utilisateur: UtilisateurConnecte,
  dependanceId: string,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const dependance = await tx.tacheDependance.findUnique({
      where: { id: dependanceId },
      select: { id: true, tacheId: true },
    });
    if (!dependance) {
      return { ok: false, erreur: "Dépendance introuvable." };
    }
    const retirees = await tx.tacheDependance.deleteMany({ where: { id: dependance.id } });
    if (retirees.count === 0) {
      return { ok: false, erreur: "Vous ne pouvez pas retirer cette dépendance." };
    }
    return { ok: true, id: dependance.tacheId };
  });
}

export async function commenterTache(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieCommentaire,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const tache = await tx.tache.findUnique({
      where: { id: saisie.tacheId },
      select: { id: true },
    });
    if (!tache) {
      return { ok: false, erreur: "Tâche introuvable." };
    }
    const cree = await tx.tacheCommentaire.create({
      data: { tacheId: tache.id, auteurId: utilisateur.id, texte: saisie.texte },
      select: { id: true },
    });
    return { ok: true, id: cree.id };
  });
}

const COMMENTAIRE_FIGE =
  "Un commentaire ne se modifie ou ne s'efface que par son auteur, dans les 15 minutes.";

/** Modifie (texte) ou efface (texte nul) un commentaire : auteur, 15 minutes (base). */
export async function modifierCommentaire(
  utilisateur: UtilisateurConnecte,
  commentaireId: string,
  texte: string | null,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const commentaire = await tx.tacheCommentaire.findUnique({
      where: { id: commentaireId },
      select: { id: true, tacheId: true },
    });
    if (!commentaire) {
      return { ok: false, erreur: "Commentaire introuvable." };
    }
    const resultat =
      texte === null
        ? await tx.tacheCommentaire.deleteMany({ where: { id: commentaire.id } })
        : await tx.tacheCommentaire.updateMany({ where: { id: commentaire.id }, data: { texte } });
    if (resultat.count === 0) {
      return { ok: false, erreur: COMMENTAIRE_FIGE };
    }
    return { ok: true, id: commentaire.tacheId };
  });
}

const INCLUSION_TACHE = {
  client: { select: { id: true, numeroGroupe: true, nom: true } },
  entite: { select: { code: true } },
  responsable: { select: { id: true, prenom: true, nom: true } },
  creePar: { select: { id: true, prenom: true, nom: true } },
  declenchement: { select: { regle: { select: { code: true, libelle: true } } } },
} as const;

/** Listes : avec le dernier contrôle, pour ne pas proposer « Terminer » trop tôt. */
const INCLUSION_LISTE = {
  ...INCLUSION_TACHE,
  controles: {
    select: { resultat: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
  },
} satisfies Prisma.TacheInclude;

/**
 * Marque les tâches que la base refuserait de terminer : « contrôle requis »
 * sans contrôle validé qui vaut encore. Module Qualité fermé : aucune.
 */
async function marquerControle<
  T extends {
    controleRequis: boolean;
    controleDemandeLe: Date | null;
    controlePerimeLe: Date | null;
    controles: { resultat: ResultatControle; createdAt: Date }[];
  },
>(db: DbContextuel, taches: readonly T[]): Promise<(T & { controleAttendu: boolean })[]> {
  const qualite = taches.some((t) => t.controleRequis)
    ? await db.module.findUnique({ where: { code: "qualite" }, select: { actif: true } })
    : null;
  return taches.map((t) => ({
    ...t,
    controleAttendu:
      Boolean(qualite?.actif) &&
      t.controleRequis &&
      etatControle(t.controles[0] ?? null, t.controleDemandeLe, t.controlePerimeLe) !== "valide",
  }));
}

/**
 * Tâches de « Mes tâches » : les miennes (ouvertes), celles qui attendent
 * d'autres tâches, celles que j'ai confiées, les closes récentes.
 */
export async function chargerMesTaches(db: DbContextuel, utilisateurId: string) {
  const [miennes, bloquees, confiees, closes] = await Promise.all([
    db.tache.findMany({
      where: { responsableId: utilisateurId, statut: { in: [...STATUTS_OUVERTS] } },
      include: INCLUSION_LISTE,
      take: 200,
    }),
    db.tache.findMany({
      where: { responsableId: utilisateurId, statut: "en_attente" },
      include: INCLUSION_LISTE,
      take: 200,
    }),
    db.tache.findMany({
      where: {
        creeParId: utilisateurId,
        responsableId: { not: utilisateurId },
        statut: { in: [...STATUTS_NON_CLOS] },
      },
      include: INCLUSION_LISTE,
      take: 200,
    }),
    db.tache.findMany({
      where: {
        OR: [{ responsableId: utilisateurId }, { creeParId: utilisateurId }],
        statut: { in: ["terminee", "annulee"] },
      },
      include: INCLUSION_LISTE,
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
  ]);
  const [m, b, c, f] = await Promise.all(
    [miennes, bloquees, confiees, closes].map((liste) => marquerControle(db, liste)),
  );
  return { miennes: m!, bloquees: b!, confiees: c!, closes: f! };
}

const RESUME_TACHE = {
  id: true,
  titre: true,
  statut: true,
  echeance: true,
  responsable: { select: { id: true, prenom: true, nom: true } },
} as const;

/** Fiche d'une tâche (RLS : null si elle n'est pas visible). */
export async function chargerTache(db: DbContextuel, tacheId: string) {
  return db.tache.findUnique({
    where: { id: tacheId },
    include: {
      ...INCLUSION_TACHE,
      mandat: { select: { id: true, numero: true } },
      processus: { select: { id: true, periode: true, modele: { select: { libelle: true } } } },
      bloqueePar: {
        select: { id: true, bloqueePar: { select: RESUME_TACHE } },
        orderBy: { createdAt: "asc" },
      },
      debloque: {
        select: { id: true, tache: { select: RESUME_TACHE } },
        orderBy: { createdAt: "asc" },
      },
      commentaires: {
        select: {
          id: true,
          texte: true,
          auteurId: true,
          createdAt: true,
          updatedAt: true,
          auteur: { select: { id: true, prenom: true, nom: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}
export type FicheTache = NonNullable<Awaited<ReturnType<typeof chargerTache>>>;

/**
 * Tâches qui peuvent bloquer `tache` : non closes, visibles, du même client
 * (ou, sans client, du même responsable), hors elle-même et celles déjà liées.
 */
export async function chargerTachesBloquantesPossibles(
  db: DbContextuel,
  tache: { id: string; clientId: string | null; responsableId: string },
  dejaLiees: readonly string[],
) {
  return db.tache.findMany({
    where: {
      id: { notIn: [tache.id, ...dejaLiees] },
      statut: { in: [...STATUTS_NON_CLOS] },
      ...(tache.clientId ? { clientId: tache.clientId } : { responsableId: tache.responsableId }),
    },
    select: { id: true, titre: true, echeance: true },
    orderBy: [{ echeance: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 100,
  });
}

type TacheBrute = Awaited<ReturnType<typeof chargerMesTaches>>["miennes"][number];
/** Les relations vers un collaborateur peuvent être nulles à l'exécution (RLS), malgré le type Prisma. */
export type TacheChargee = Omit<TacheBrute, "responsable" | "creePar"> & {
  responsable: TacheBrute["responsable"] | null;
  creePar: TacheBrute["creePar"] | null;
};

/** Tâches d'un client, ouvertes d'abord (RLS : entité visible ou tâche groupe). */
export async function chargerTachesClient(db: DbContextuel, clientId: string) {
  const taches = await db.tache.findMany({
    where: { clientId },
    include: INCLUSION_LISTE,
    orderBy: [{ statut: "asc" }, { echeance: "asc" }],
    take: 200,
  });
  return marquerControle(db, taches);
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

/**
 * Clients proposés à la création d'une tâche (refonte UX) : ceux dont je suis
 * conseiller, par nom. Lecture seule sous RLS (fiches visibles seulement).
 */
export async function chargerMesClients(db: DbContextuel, utilisateurId: string, limite = 200) {
  return db.client.findMany({
    where: { statut: { not: "efface" }, affectations: { some: { utilisateurId } } },
    select: { numeroGroupe: true, nom: true },
    orderBy: [{ nom: "asc" }, { numeroGroupe: "asc" }],
    take: limite,
  });
}

/**
 * Membres et responsables de mes équipes (celles dont je suis membre ou
 * responsable), moi compris. RLS des équipes et des collaborateurs en plus.
 */
async function membresDeMesEquipes(db: DbContextuel, utilisateurId: string): Promise<string[]> {
  const equipes = await db.equipe.findMany({
    where: {
      actif: true,
      OR: [{ responsableId: utilisateurId }, { membres: { some: { utilisateurId } } }],
    },
    select: { responsableId: true, membres: { select: { utilisateurId: true } } },
  });
  const ids = equipes.flatMap((e) => [
    ...(e.responsableId ? [e.responsableId] : []),
    ...e.membres.map((m) => m.utilisateurId),
  ]);
  return [...new Set([utilisateurId, ...ids])];
}

/**
 * Tâches d'une vue de « Mes tâches » selon les filtres (FMS lot 2, étape 2.2).
 * Sans statut choisi : les tâches non closes ; le tableau ajoute les terminées
 * récentes ; le calendrier se limite au mois affiché. La RLS borne toujours
 * le résultat à ce que l'utilisateur voit.
 */
export async function chargerTachesVue(
  db: DbContextuel,
  utilisateurId: string,
  filtres: FiltresTaches,
  options: { vue: VueTaches; aujourdhui: Date; bornes?: { du: Date; au: Date }; plafond?: number },
) {
  const { vue, aujourdhui, bornes, plafond = 500 } = options;
  const et: Prisma.TacheWhereInput[] = [];

  if (filtres.responsable) {
    et.push({ responsableId: filtres.responsable });
  } else {
    switch (porteeEffective(filtres, vue)) {
      case "miennes":
        et.push({ responsableId: utilisateurId });
        break;
      case "confiees":
        et.push({ creeParId: utilisateurId, responsableId: { not: utilisateurId } });
        break;
      case "equipe":
        et.push({ responsableId: { in: await membresDeMesEquipes(db, utilisateurId) } });
        break;
      case "toutes":
        break;
    }
  }

  // Un processus se suit en entier : tâches closes comprises.
  if (filtres.statut) {
    et.push({ statut: filtres.statut });
  } else if (filtres.processus) {
    et.push({ processusId: { not: null } });
  } else if (vue === "tableau") {
    const depuis = new Date(aujourdhui.getTime() - JOURS_TERMINEES_TABLEAU * 86_400_000);
    et.push({
      OR: [
        { statut: { in: [...STATUTS_NON_CLOS] } },
        { statut: "terminee", termineeLe: { gte: depuis } },
      ],
    });
  } else {
    et.push({ statut: { in: [...STATUTS_NON_CLOS] } });
  }
  if (filtres.retard) {
    et.push({ statut: { in: ["a_faire", "en_cours"] }, echeance: { lt: aujourdhui } });
  }
  if (filtres.entite) et.push({ entite: { code: filtres.entite } });
  if (filtres.client) et.push({ client: { numeroGroupe: filtres.client } });
  if (filtres.mandat) et.push({ mandat: { numero: filtres.mandat } });
  if (filtres.processus) et.push({ processusId: filtres.processus });
  if (bornes) et.push({ echeance: { gte: bornes.du, lt: bornes.au } });

  const taches = await db.tache.findMany({
    where: { AND: et },
    include: { ...INCLUSION_LISTE, mandat: { select: { id: true, numero: true } } },
    orderBy: [{ echeance: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: plafond,
  });
  return marquerControle(db, taches);
}
