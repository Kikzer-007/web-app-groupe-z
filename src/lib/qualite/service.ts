import "server-only";
import type { ReponsePoint, ResultatControle } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbTransaction } from "@/lib/db";
import { etatControle, messageQualite, type SaisieChecklist, type SaisiePoint } from "./regles";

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
  },
) {
  if (!tache.controleRequis) return null;
  const [checklist, controles, [droit]] = await Promise.all([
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
        controleur: { select: { prenom: true, nom: true } },
        points: {
          orderBy: { ordre: "asc" },
          select: { libelle: true, obligatoire: true, reponse: true },
        },
      },
    }),
    tx.$queryRaw<{ peut: boolean; module: boolean }[]>`
      SELECT app_peut_controler(${tache.id}) AS peut, app_module_ouvert('qualite') AS module`,
  ]);
  if (!droit?.module) return null;
  const dernier = (controles[0]?.resultat ?? null) as ResultatControle | null;
  return {
    checklist,
    controles,
    peutControler: Boolean(droit.peut),
    etat: etatControle(dernier, tache.controleDemandeLe),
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
  },
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const [ligne] = await tx.$queryRaw<{ id: string }[]>`
        SELECT app_enregistrer_controle(${saisie.tacheId}, ${saisie.resultat},
          ${saisie.commentaire ?? null}, ${JSON.stringify(saisie.reponses)}::jsonb) AS id`;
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
