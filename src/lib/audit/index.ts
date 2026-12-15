import "server-only";
import type { ActionAudit } from "@/generated/prisma/enums";
import { dbPour, Prisma, type ContexteAcces } from "@/lib/db";

/**
 * Journal d'audit — partie applicative.
 *
 * Les créations, modifications et suppressions sont journalisées par des
 * triggers PostgreSQL (migration audit_triggers) : rien à faire côté code.
 * Ce module couvre ce que la base ne peut pas voir :
 *  - les lectures de fiche (`journaliserLecture`), à appeler dans chaque
 *    chargeur de page de fiche ;
 *  - les événements de session et de sécurité (`journaliserEvenement`).
 */

export type LectureAuditee = {
  /** Nom de la ressource lue (table ou écran), ex. "client", "utilisateur". */
  ressource: string;
  ressourceId: string;
  clientId?: string;
  entiteId?: string;
  /** Détails non sensibles (ex. motif d'un export nLPD). */
  details?: Prisma.InputJsonValue;
};

export type EvenementAudite = {
  /**
   * `modification` : événement de sécurité d'un compte hors table métier
   * (mot de passe défini ou changé, double authentification activée,
   * invitation envoyée), sans jamais la valeur elle-même.
   */
  action: Extract<
    ActionAudit,
    "connexion" | "deconnexion" | "connexion_refusee" | "acces_refuse" | "modification"
  >;
  /** Ce qui était visé : route, permission, écran. */
  ressource: string;
  ressourceId?: string;
  clientId?: string;
  entiteId?: string;
  /** Détails non sensibles (raison du refus, méthode d'authentification...). */
  details?: Prisma.InputJsonValue;
};

function acteur(ctx: ContexteAcces) {
  switch (ctx.type) {
    case "utilisateur":
      return { acteurType: "utilisateur" as const, utilisateurId: ctx.utilisateurId };
    case "service":
      return { acteurType: "service" as const, acteurLibelle: ctx.libelle };
    case "systeme":
      return { acteurType: "systeme" as const, acteurLibelle: ctx.libelle };
  }
}

function requete(ctx: ContexteAcces) {
  return {
    requeteId: ctx.requete?.requeteId,
    ip: ctx.requete?.ip,
    userAgent: ctx.requete?.userAgent,
  };
}

/**
 * Insère la ligne de journal. Si la fiche de l'utilisateur a disparu entre-temps
 * (supprimée par un administrateur pendant que sa session vivait encore), la
 * trace est gardée comme le fait le trigger SQL : `utilisateur_id` nul et
 * `acteur_libelle` « utilisateur:<id> ». Le journal ne perd jamais un événement.
 */
async function inserer(
  ctx: ContexteAcces,
  donnees: Omit<
    Prisma.JournalAuditUncheckedCreateInput,
    "acteurType" | "utilisateurId" | "acteurLibelle"
  >,
): Promise<void> {
  const db = dbPour(ctx);
  try {
    await db.journalAudit.create({ data: { ...acteur(ctx), ...requete(ctx), ...donnees } });
  } catch (erreur) {
    const fkUtilisateur =
      erreur instanceof Prisma.PrismaClientKnownRequestError &&
      erreur.code === "P2003" &&
      ctx.type === "utilisateur";
    if (!fkUtilisateur) throw erreur;
    await db.journalAudit.create({
      data: {
        acteurType: "utilisateur",
        acteurLibelle: `utilisateur:${ctx.utilisateurId}`,
        ...requete(ctx),
        ...donnees,
      },
    });
  }
}

/** Enregistre la lecture d'une fiche par l'acteur du contexte. */
export async function journaliserLecture(
  ctx: ContexteAcces,
  lecture: LectureAuditee,
): Promise<void> {
  await inserer(ctx, {
    action: "lecture",
    ressource: lecture.ressource,
    ressourceId: lecture.ressourceId,
    clientId: lecture.clientId,
    entiteId: lecture.entiteId,
    apres: lecture.details,
  });
}

/**
 * Enregistre un événement de session ou de sécurité. Pour un utilisateur
 * inconnu (connexion refusée avant création du compte), passer un contexte
 * `systeme` avec le libellé "sso" et l'e-mail dans `details`.
 */
export async function journaliserEvenement(
  ctx: ContexteAcces,
  evenement: EvenementAudite,
): Promise<void> {
  await inserer(ctx, {
    action: evenement.action,
    ressource: evenement.ressource,
    ressourceId: evenement.ressourceId,
    clientId: evenement.clientId,
    entiteId: evenement.entiteId,
    apres: evenement.details,
  });
}
