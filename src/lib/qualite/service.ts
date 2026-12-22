import "server-only";
import type { ReponsePoint, ResultatControle } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbTransaction } from "@/lib/db";
import type { Prisma } from "@/lib/db";
import {
  compterParCause,
  etatControle,
  moisDe,
  type FiltresQualite,
  messageQualite,
  type SaisieAnomalie,
  type SaisieCause,
  type SaisieChecklist,
  type SaisiePoint,
} from "./regles";

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

const echec = (erreur: unknown, defaut: string): Resultat => ({
  ok: false,
  erreur: messageQualite(erreur) ?? defaut,
});

// --- Listes de contrôle (qualite.parametrer, RLS) -----------------------------------------

export async function chargerChecklists(tx: DbTransaction) {
  return tx.checklistModele.findMany({
    orderBy: [{ actif: "desc" }, { libelle: "asc" }],
    select: {
      id: true,
      libelle: true,
      actif: true,
      updatedAt: true,
      prestation: { select: { id: true, libelle: true, entite: { select: { code: true } } } },
      points: {
        orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
        select: { id: true, ordre: true, libelle: true, obligatoire: true },
      },
    },
  });
}

export async function enregistrerChecklist(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieChecklist,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const data = {
        libelle: saisie.libelle,
        prestationId: saisie.prestationId ?? null,
        actif: saisie.actif,
      };
      const ligne = saisie.checklistId
        ? await tx.checklistModele.update({
            where: { id: saisie.checklistId },
            data,
            select: { id: true },
          })
        : await tx.checklistModele.create({ data, select: { id: true } });
      return { ok: true as const, id: ligne.id };
    });
  } catch (erreur) {
    return echec(erreur, "La liste n'a pas pu être enregistrée.");
  }
}

export async function enregistrerPoint(
  utilisateur: UtilisateurConnecte,
  saisie: SaisiePoint,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      if (saisie.pointId) {
        const n = await tx.checklistPoint.updateMany({
          where: { id: saisie.pointId, checklistId: saisie.checklistId },
          data: { libelle: saisie.libelle, obligatoire: saisie.obligatoire },
        });
        return n.count === 1
          ? { ok: true as const, id: saisie.pointId }
          : { ok: false as const, erreur: "Point introuvable." };
      }
      const dernier = await tx.checklistPoint.aggregate({
        where: { checklistId: saisie.checklistId },
        _max: { ordre: true },
      });
      const cree = await tx.checklistPoint.create({
        data: {
          checklistId: saisie.checklistId,
          ordre: (dernier._max.ordre ?? 0) + 1,
          libelle: saisie.libelle,
          obligatoire: saisie.obligatoire,
        },
        select: { id: true },
      });
      return { ok: true as const, id: cree.id };
    });
  } catch (erreur) {
    return echec(erreur, "Le point n'a pas pu être enregistré.");
  }
}

export async function retirerPoint(
  utilisateur: UtilisateurConnecte,
  saisie: { checklistId: string; pointId: string },
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.checklistPoint.deleteMany({
        where: { id: saisie.pointId, checklistId: saisie.checklistId },
      });
      return n.count === 1
        ? { ok: true as const, id: saisie.pointId }
        : { ok: false as const, erreur: "Point introuvable." };
    });
  } catch (erreur) {
    return echec(erreur, "Le point n'a pas pu être retiré.");
  }
}

// --- Causes d'anomalie (qualite.parametrer, RLS) ----------------------------------------

export async function chargerCauses(tx: DbTransaction) {
  return tx.causeAnomalie.findMany({
    orderBy: [{ actif: "desc" }, { ordre: "asc" }, { libelle: "asc" }],
    select: {
      id: true,
      libelle: true,
      ordre: true,
      actif: true,
      _count: { select: { anomalies: true } },
    },
  });
}

export async function enregistrerCause(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieCause,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const data = { libelle: saisie.libelle, ordre: saisie.ordre, actif: saisie.actif };
      const ligne = saisie.causeId
        ? await tx.causeAnomalie.update({
            where: { id: saisie.causeId },
            data,
            select: { id: true },
          })
        : await tx.causeAnomalie.create({ data, select: { id: true } });
      return { ok: true as const, id: ligne.id };
    });
  } catch (erreur) {
    const texte = erreur instanceof Error ? erreur.message : "";
    return {
      ok: false,
      erreur: /unique|P2002/i.test(texte)
        ? "Une cause porte déjà ce libellé."
        : "La cause n'a pas pu être enregistrée.",
    };
  }
}

// --- Anomalies --------------------------------------------------------------------------

export const SELECTION_ANOMALIE = {
  id: true,
  gravite: true,
  statut: true,
  description: true,
  createdAt: true,
  traiteeLe: true,
  cause: { select: { libelle: true } },
  controlePoint: { select: { libelle: true } },
} as const;

/** Corrigée ou acceptée, à la main (direction, ou le contrôleur qui l'a relevée). */
export async function traiterAnomalie(
  utilisateur: UtilisateurConnecte,
  saisie: { anomalieId: string; statut: "corrigee" | "acceptee" },
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      await tx.$executeRaw`SELECT app_traiter_anomalie(${saisie.anomalieId}, ${saisie.statut})`;
      return { ok: true as const, id: saisie.anomalieId };
    });
  } catch (erreur) {
    return echec(erreur, "L'anomalie n'a pas pu être traitée.");
  }
}

/** Tâche de correction (L5-3) : le contrôle dont elle découle, ses anomalies. */
export async function chargerCorrection(tx: DbTransaction, tacheId: string) {
  return tx.controle.findUnique({
    where: { tacheCorrectionId: tacheId },
    select: {
      id: true,
      createdAt: true,
      tache: { select: { id: true, titre: true } },
      anomalies: { orderBy: { createdAt: "asc" }, select: SELECTION_ANOMALIE },
    },
  });
}

// --- Contrôle d'une tâche ----------------------------------------------------------------

/**
 * Encart Contrôle de la fiche d'une tâche : la liste à appliquer, les
 * contrôles déjà faits (lisibles selon la RLS), et si l'utilisateur peut
 * contrôler (`app_peut_controler`, quatre yeux compris). Null si la tâche ne
 * demande pas de contrôle ou si le module Qualité est fermé.
 */
export async function chargerControleTache(
  tx: DbTransaction,
  tache: {
    id: string;
    controleRequis: boolean;
    checklistId: string | null;
    controleDemandeLe: Date | null;
    controlePerimeLe: Date | null;
  },
) {
  if (!tache.controleRequis) return null;
  const [checklist, controles, causes, [droit]] = await Promise.all([
    tache.checklistId
      ? tx.checklistModele.findUnique({
          where: { id: tache.checklistId },
          select: {
            libelle: true,
            points: {
              orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
              select: { id: true, libelle: true, obligatoire: true },
            },
          },
        })
      : null,
    tx.controle.findMany({
      where: { tacheId: tache.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        resultat: true,
        commentaire: true,
        checklistLibelle: true,
        createdAt: true,
        controleurId: true,
        controleur: { select: { prenom: true, nom: true } },
        points: {
          orderBy: { ordre: "asc" },
          select: { libelle: true, obligatoire: true, reponse: true },
        },
        anomalies: { orderBy: { createdAt: "asc" }, select: SELECTION_ANOMALIE },
        tacheCorrection: { select: { id: true, titre: true, statut: true } },
      },
    }),
    tx.causeAnomalie.findMany({
      where: { actif: true },
      orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
      select: { id: true, libelle: true },
    }),
    tx.$queryRaw<{ peut: boolean; module: boolean }[]>`
      SELECT app_peut_controler(${tache.id}) AS peut, app_module_ouvert('qualite') AS module`,
  ]);
  if (!droit?.module) return null;
  const etat = etatControle(controles[0] ?? null, tache.controleDemandeLe, tache.controlePerimeLe);
  return {
    checklist,
    controles,
    causes,
    peutControler: Boolean(droit.peut),
    etat,
    /** Validé avant que le travail reprenne : un nouveau contrôle est nécessaire. */
    perime: etat !== "valide" && controles[0]?.resultat === "valide",
  };
}

export type ControleTache = NonNullable<Awaited<ReturnType<typeof chargerControleTache>>>;

export async function enregistrerControle(
  utilisateur: UtilisateurConnecte,
  saisie: {
    tacheId: string;
    resultat: ResultatControle;
    commentaire?: string | undefined;
    reponses: Record<string, ReponsePoint>;
    anomalies?: Record<string, SaisieAnomalie>;
  },
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const [ligne] = await tx.$queryRaw<{ id: string }[]>`
        SELECT app_enregistrer_controle(${saisie.tacheId}, ${saisie.resultat},
          ${saisie.commentaire ?? null}, ${JSON.stringify(saisie.reponses)}::jsonb,
          ${JSON.stringify(saisie.anomalies ?? {})}::jsonb) AS id`;
      return { ok: true as const, id: ligne!.id };
    });
  } catch (erreur) {
    return echec(erreur, "Le contrôle n'a pas pu être enregistré.");
  }
}

/** Le responsable signale que le travail est prêt à être contrôlé. */
export async function demanderControle(
  utilisateur: UtilisateurConnecte,
  tacheId: string,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.tache.updateMany({
        where: {
          id: tacheId,
          controleRequis: true,
          statut: { notIn: ["terminee", "annulee"] },
        },
        data: { controleDemandeLe: new Date() },
      });
      return n.count === 1
        ? { ok: true as const, id: tacheId }
        : { ok: false as const, erreur: "Vous ne pouvez pas demander le contrôle de cette tâche." };
    });
  } catch (erreur) {
    return echec(erreur, "La demande de contrôle a échoué.");
  }
}

/** Marquer ou démarquer « contrôle requis » (droits vérifiés en base). */
export async function changerControleRequis(
  utilisateur: UtilisateurConnecte,
  saisie: { tacheId: string; controleRequis: boolean; checklistId?: string | undefined },
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.tache.updateMany({
        where: { id: saisie.tacheId, statut: { notIn: ["terminee", "annulee"] } },
        data: {
          controleRequis: saisie.controleRequis,
          checklistId: saisie.controleRequis ? (saisie.checklistId ?? null) : null,
        },
      });
      return n.count === 1
        ? { ok: true as const, id: saisie.tacheId }
        : { ok: false as const, erreur: "Vous ne pouvez pas modifier cette tâche." };
    });
  } catch (erreur) {
    return echec(erreur, "Le contrôle requis n'a pas pu être changé.");
  }
}

/**
 * Qui peut changer « contrôle requis » sur une tâche (miroir de la règle en
 * base) : qualite.parametrer, ou attribuer le mandat sans être le responsable
 * de la tâche.
 */
export async function peutChangerControleRequis(
  tx: DbTransaction,
  tache: { mandatId: string | null; responsableId: string },
  utilisateur: UtilisateurConnecte,
): Promise<boolean> {
  const [ligne] = await tx.$queryRaw<{ ok: boolean }[]>`
    SELECT app_module_ouvert('qualite') AND (
      (app_a_permission('qualite.parametrer'))
      OR (${tache.mandatId}::text IS NOT NULL AND app_peut_attribuer_mandat(${tache.mandatId}::text)
          AND ${tache.responsableId}::text <> ${utilisateur.id}::text)
    ) AS ok`;
  return Boolean(ligne?.ok);
}

// --- Page Qualité (qualite.consulter ; RLS) ------------------------------------------------

/** Filtres communs aux contrôles et aux anomalies : période, prestation, contrôleur. */
function filtreControles(f: FiltresQualite, avecPeriode: boolean): Prisma.ControleWhereInput {
  return {
    ...(avecPeriode
      ? { createdAt: { gte: f.periode.du, lt: new Date(f.periode.au.getTime() + 86_400_000) } }
      : {}),
    ...(f.prestation ? { prestationId: f.prestation } : {}),
    ...(f.controleur ? { controleurId: f.controleur } : {}),
  };
}

export const PLAFOND_LISTE = 200;

/** Contrôles faits dans la période (aussi pour l'export). */
export async function chargerControles(tx: DbTransaction, f: FiltresQualite, plafond: number) {
  return tx.controle.findMany({
    where: filtreControles(f, true),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: plafond,
    select: {
      id: true,
      createdAt: true,
      resultat: true,
      checklistLibelle: true,
      clientEfface: true,
      tache: { select: { id: true, titre: true } },
      mandat: { select: { numero: true, client: { select: { nom: true, numeroGroupe: true } } } },
      prestation: { select: { libelle: true } },
      controleur: { select: { prenom: true, nom: true } },
      _count: { select: { anomalies: true } },
    },
  });
}

/** Anomalies : celles de la période, ou toutes les ouvertes (aussi pour l'export). */
export async function chargerAnomalies(
  tx: DbTransaction,
  f: FiltresQualite,
  plafond: number,
  ouvertesSeules: boolean,
) {
  return tx.anomalie.findMany({
    where: {
      ...(ouvertesSeules ? { statut: "ouverte" as const } : {}),
      controle: filtreControles(f, !ouvertesSeules),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: plafond,
    select: {
      ...SELECTION_ANOMALIE,
      controle: {
        select: {
          createdAt: true,
          tache: { select: { id: true, titre: true } },
          tacheCorrection: { select: { id: true, statut: true } },
          mandat: { select: { numero: true } },
          prestation: { select: { libelle: true } },
        },
      },
    },
  });
}

/**
 * Page Qualité : tâches qui attendent un contrôle, contrôles faits,
 * anomalies ouvertes, anomalies par cause et par mois. Les contrôleurs et
 * prestations proposés en filtre sont ceux des contrôles lisibles.
 */
export async function chargerTableauQualite(tx: DbTransaction, f: FiltresQualite) {
  const [enAttente, controles, ouvertes, periode, filtres] = await Promise.all([
    tx.tache.findMany({
      where: {
        controleRequis: true,
        controleDemandeLe: { not: null },
        statut: { notIn: ["terminee", "annulee"] },
        ...(f.prestation
          ? {
              OR: [
                { etape: { prestationId: f.prestation } },
                { checklist: { prestationId: f.prestation } },
              ],
            }
          : {}),
      },
      orderBy: [{ controleDemandeLe: "asc" }, { id: "asc" }],
      take: PLAFOND_LISTE,
      select: {
        id: true,
        titre: true,
        echeance: true,
        controleDemandeLe: true,
        responsable: { select: { prenom: true, nom: true } },
        mandat: { select: { numero: true } },
        client: { select: { nom: true, numeroGroupe: true } },
      },
    }),
    chargerControles(tx, f, PLAFOND_LISTE),
    chargerAnomalies(tx, f, PLAFOND_LISTE, true),
    tx.anomalie.findMany({
      where: { controle: filtreControles(f, true) },
      take: 5000,
      select: {
        createdAt: true,
        gravite: true,
        statut: true,
        cause: { select: { libelle: true } },
      },
    }),
    Promise.all([
      tx.controle.findMany({
        distinct: ["controleurId"],
        select: { controleur: { select: { id: true, prenom: true, nom: true } } },
      }),
      tx.prestation.findMany({
        where: { controles: { some: {} } },
        orderBy: { libelle: "asc" },
        select: { id: true, libelle: true },
      }),
    ]),
  ]);
  const mois = moisDe(f.periode);
  return {
    enAttente,
    controles,
    ouvertes,
    mois,
    parCause: compterParCause(
      periode.map((a) => ({ ...a, cause: a.cause.libelle })),
      mois,
    ),
    controleurs: filtres[0]
      .map((c) => c.controleur)
      .sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, "fr")),
    prestations: filtres[1],
  };
}

/**
 * Accueil (étape 5.5) : les contrôles que je peux faire (`app_peut_controler`,
 * jamais l'auteur), les plus anciens d'abord. Module fermé : aucun.
 */
export async function chargerControlesAFaire(tx: DbTransaction, limite = 5) {
  const ids = await tx.$queryRaw<{ id: string }[]>`
    SELECT t.id FROM tache t
    WHERE t.controle_requis AND t.controle_demande_le IS NOT NULL
      AND t.statut NOT IN ('terminee', 'annulee')
      AND app_peut_controler(t.id)
    ORDER BY t.controle_demande_le, t.id
    LIMIT ${limite}`;
  if (ids.length === 0) return [];
  const taches = await tx.tache.findMany({
    where: { id: { in: ids.map((i) => i.id) } },
    select: {
      id: true,
      titre: true,
      controleDemandeLe: true,
      responsable: { select: { prenom: true, nom: true } },
      client: { select: { nom: true } },
    },
  });
  // Même ordre que la requête ; une tâche que la RLS cache ne s'affiche pas.
  return ids.flatMap((i) => taches.filter((t) => t.id === i.id));
}
