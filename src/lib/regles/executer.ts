import "server-only";
import type { EntiteCode, TypeEvenement } from "@/generated/prisma/enums";
import {
  dbPour,
  transactionPour,
  type ContexteAcces,
  type DbTransaction,
  type Prisma,
} from "@/lib/db";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { ENTITE_SOURCE_PAR_TYPE, validerDonnees } from "./evenements";
import { evaluer, type ContexteEvaluation, type Decision, type EvenementEvaluable } from "./moteur";

/**
 * Exécution du moteur de règles (phase 3, étape 2).
 *
 * Tout passe par l'acteur `systeme` « moteur-regles » : il lit les événements
 * de toutes les entités, écrit les déclenchements (réservés à cet acteur par
 * RLS) et crée les tâches et opportunités chez l'entité cible. Les triggers
 * journalisent chaque écriture avec cet acteur ; le déclenchement garde la
 * trace (règle, événement, valeurs comparées, destinataire).
 *
 * Une transaction par règle : l'échec d'une règle (pas de destinataire, action
 * indisponible) est enregistré comme déclenchement `erreur` et ne bloque ni les
 * autres règles ni les autres événements. Le cron rejoue les événements
 * `a_traiter` et `erreur` ; le couple (règle, événement) est unique, donc
 * rejouer ne duplique rien.
 */

export const ACTEUR_MOTEUR = "moteur-regles";

export const contexteMoteur = (requete?: ContexteAcces["requete"]): ContexteAcces => ({
  type: "systeme",
  libelle: ACTEUR_MOTEUR,
  requete,
});

export type BilanEvenement = {
  evenementId: string;
  statut: "traite" | "erreur" | "introuvable";
  declenchements: { regle: string; statut: string; message?: string }[];
};

export type BilanExecution = {
  evenements: number;
  traites: number;
  erreurs: number;
  crees: number;
  ignores: number;
};

/** Les détails d'une décision sont des valeurs JSON simples (nombres, chaînes, listes). */
const json = (d: Record<string, unknown> | undefined) => d as Prisma.InputJsonObject | undefined;

type Destinataire = { utilisateurId: string; via: "affectation" | "responsable_defaut" } | null;

export async function trouverDestinataire(
  tx: DbTransaction,
  clientId: string,
  entiteCibleId: string,
): Promise<Destinataire> {
  const affectations = await tx.affectation.findMany({
    where: { clientId, entiteId: entiteCibleId, utilisateur: { actif: true } },
    select: { utilisateurId: true, role: true },
  });
  const principal = affectations.find((a) => a.role === "conseiller_principal") ?? affectations[0];
  if (principal) {
    return { utilisateurId: principal.utilisateurId, via: "affectation" };
  }
  const entite = await tx.entite.findUnique({
    where: { id: entiteCibleId },
    select: { responsableDefaut: { select: { id: true, actif: true } } },
  });
  if (entite?.responsableDefaut?.actif) {
    return { utilisateurId: entite.responsableDefaut.id, via: "responsable_defaut" };
  }
  return null;
}

/** Contexte d'évaluation d'un événement : consentement, services actifs, événements antérieurs. */
async function chargerContexte(
  ctx: ContexteAcces,
  evenement: { id: string; clientId: string; survenuLe: Date },
): Promise<ContexteEvaluation | null> {
  const db = dbPour(ctx);
  const client = await db.client.findUnique({
    where: { id: evenement.clientId },
    select: {
      nom: true,
      type: true,
      statut: true,
      entites: {
        where: { statut: "actif" },
        select: { services: true, entite: { select: { code: true } } },
      },
      consentements: {
        where: { statut: "signe", texte: { code: "partage_intra_groupe" } },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!client || client.statut === "efface") return null;
  const anterieurs = await db.evenementMetier.findMany({
    where: {
      clientId: evenement.clientId,
      id: { not: evenement.id },
      survenuLe: { lte: evenement.survenuLe },
    },
    orderBy: [{ survenuLe: "desc" }, { createdAt: "desc" }],
    select: { type: true, donnees: true, survenuLe: true },
    take: 200,
  });
  const servicesActifs: Partial<Record<EntiteCode, string[]>> = {};
  for (const ce of client.entites) {
    servicesActifs[ce.entite.code] = ce.services;
  }
  return {
    client: { nom: client.nom, type: client.type },
    consentementPartage: client.consentements.length > 0,
    servicesActifs,
    evenementsAnterieurs: anterieurs.map((a) => ({
      type: a.type,
      donnees: (a.donnees ?? {}) as Record<string, unknown>,
      survenuLe: a.survenuLe,
    })),
    aujourdhui: aujourdhuiUtc(),
  };
}

type RegleChargee = {
  id: string;
  code: string;
  libelle: string;
  typeEvenement: TypeEvenement;
  action: "opportunite" | "tache" | "alerte" | "piece_validation";
  parametres: unknown;
  entiteCibleId: string;
  entiteCible: { code: EntiteCode };
};

/** Écrit le déclenchement et ses résultats, dans une transaction. */
async function appliquerDecision(
  ctx: ContexteAcces,
  regle: RegleChargee,
  evenement: { id: string; clientId: string; type: TypeEvenement },
  decision: Decision,
): Promise<{ statut: string; message?: string }> {
  return transactionPour(ctx, async (tx) => {
    const base = {
      regleId: regle.id,
      evenementId: evenement.id,
      clientId: evenement.clientId,
      entiteCibleId: regle.entiteCibleId,
    };
    if (decision.statut !== "cree") {
      await tx.declenchementRegle.create({
        data: {
          ...base,
          statut: decision.statut,
          message: decision.message,
          details: decision.statut === "erreur" ? undefined : json(decision.details),
        },
      });
      return { statut: decision.statut, message: decision.message };
    }
    const premier = decision.resultats[0];
    if (!premier) {
      await tx.declenchementRegle.create({
        data: { ...base, statut: "erreur", message: "La règle n'a produit aucun résultat" },
      });
      return { statut: "erreur", message: "La règle n'a produit aucun résultat" };
    }
    if (premier.type === "element_validation") {
      // Pièce comptable proposée à la fiduciaire : aucun destinataire, la file
      // de validation est commune à l'entité cible (étape 6).
      const declenchement = await tx.declenchementRegle.create({
        data: {
          ...base,
          statut: "cree",
          resultatType: "element_validation",
          resultatId: "en-cours",
          details: json(decision.details),
        },
        select: { id: true },
      });
      const element = await tx.elementValidation.create({
        data: {
          type: "piece_comptable",
          clientId: evenement.clientId,
          entiteId: regle.entiteCibleId,
          origine: "regle",
          declenchementId: declenchement.id,
          donnees: {
            date: premier.date,
            libelle: premier.libelle,
            compteDebit: premier.compteDebit,
            compteCredit: premier.compteCredit,
            montant: premier.montant,
            codeTva: premier.codeTva,
            reference: premier.reference,
          },
        },
        select: { id: true },
      });
      await tx.declenchementRegle.update({
        where: { id: declenchement.id },
        data: { resultatId: element.id },
      });
      return { statut: "cree" };
    }
    const destinataire = await trouverDestinataire(tx, evenement.clientId, regle.entiteCibleId);
    if (!destinataire) {
      const message = `Aucun destinataire : ni affectation du client chez ${regle.entiteCible.code}, ni responsable par défaut de l'entité`;
      await tx.declenchementRegle.create({
        data: { ...base, statut: "erreur", message, details: json(decision.details) },
      });
      return { statut: "erreur", message };
    }
    const details = { ...decision.details, destinataire: destinataire.via };
    const declenchement = await tx.declenchementRegle.create({
      data: {
        ...base,
        statut: "cree",
        resultatType: premier.type === "tache" ? "tache" : "opportunite",
        // Rempli juste après : la contrainte exige un résultat pour le statut « cree ».
        resultatId: "en-cours",
        details: json(details),
      },
      select: { id: true },
    });
    let resultatId = "";
    for (const r of decision.resultats) {
      if (r.type === "tache") {
        const tache = await tx.tache.create({
          data: {
            clientId: evenement.clientId,
            entiteId: regle.entiteCibleId,
            titre: r.titre,
            description: r.description,
            echeance: r.echeance,
            priorite: r.priorite,
            responsableId: destinataire.utilisateurId,
            declenchementId: declenchement.id,
          },
          select: { id: true },
        });
        resultatId ||= tache.id;
      } else if (r.type === "opportunite") {
        const opportunite = await tx.opportunite.create({
          data: {
            clientId: evenement.clientId,
            entiteId: regle.entiteCibleId,
            service: r.service,
            titre: r.titre,
            description: r.description,
            statut: "detectee",
            origine: "regle",
            declenchementId: declenchement.id,
            responsableId: destinataire.utilisateurId,
            montantEstime: r.montantEstime,
          },
          select: { id: true },
        });
        resultatId ||= opportunite.id;
      }
    }
    await tx.declenchementRegle.update({
      where: { id: declenchement.id },
      data: { resultatId },
    });
    return { statut: "cree" };
  });
}

/**
 * Traite un événement : évalue chaque règle active de son type qui n'a pas
 * encore de déclenchement, puis marque l'événement `traite` ou `erreur`.
 */
export async function traiterEvenement(
  evenementId: string,
  options: { requete?: ContexteAcces["requete"] } = {},
): Promise<BilanEvenement> {
  const ctx = contexteMoteur(options.requete);
  const db = dbPour(ctx);
  const evenement = await db.evenementMetier.findUnique({
    where: { id: evenementId },
    select: {
      id: true,
      type: true,
      clientId: true,
      donnees: true,
      survenuLe: true,
      statutTraitement: true,
      declenchements: {
        select: { regleId: true, statut: true, regle: { select: { code: true } }, message: true },
      },
    },
  });
  if (!evenement) {
    return { evenementId, statut: "introuvable", declenchements: [] };
  }
  // Un rejeu reprend les déclenchements en erreur ; les autres sont définitifs.
  const enErreur = evenement.declenchements
    .filter((d) => d.statut === "erreur")
    .map((d) => d.regleId);
  if (enErreur.length > 0) {
    await db.declenchementRegle.deleteMany({
      where: { evenementId: evenement.id, regleId: { in: enErreur } },
    });
  }
  const deja = new Set(
    evenement.declenchements.filter((d) => d.statut !== "erreur").map((d) => d.regleId),
  );
  const regles = await db.regle.findMany({
    where: { typeEvenement: evenement.type, active: true },
    orderBy: [{ ordre: "asc" }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      libelle: true,
      typeEvenement: true,
      action: true,
      parametres: true,
      entiteCibleId: true,
      entiteCible: { select: { code: true } },
    },
  });
  const contexte = await chargerContexte(ctx, evenement);
  const bilan: BilanEvenement["declenchements"] = evenement.declenchements
    .filter((d) => d.statut !== "erreur")
    .map((d) => ({
      regle: d.regle.code,
      statut: d.statut,
      ...(d.message ? { message: d.message } : {}),
    }));
  const evaluable: EvenementEvaluable = {
    type: evenement.type,
    donnees: (evenement.donnees ?? {}) as Record<string, unknown>,
    survenuLe: evenement.survenuLe,
  };
  let erreurs: string[] = [];
  for (const regle of regles) {
    if (deja.has(regle.id)) continue;
    const decision: Decision = contexte
      ? evaluer(
          {
            code: regle.code,
            libelle: regle.libelle,
            typeEvenement: regle.typeEvenement,
            action: regle.action,
            entiteCible: regle.entiteCible.code,
            parametres: regle.parametres,
          },
          evaluable,
          contexte,
        )
      : { statut: "ignore_condition", message: "Client introuvable ou effacé" };
    let resultat: { statut: string; message?: string };
    try {
      resultat = await appliquerDecision(ctx, regle, evenement, decision);
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 500) : "Erreur inattendue";
      // Le déclenchement d'erreur est écrit hors de la transaction qui a échoué.
      await db.declenchementRegle.create({
        data: {
          regleId: regle.id,
          evenementId: evenement.id,
          clientId: evenement.clientId,
          entiteCibleId: regle.entiteCibleId,
          statut: "erreur",
          message,
        },
      });
      resultat = { statut: "erreur", message };
    }
    if (resultat.statut === "erreur") {
      erreurs = [...erreurs, `${regle.code} : ${resultat.message ?? "erreur"}`];
    }
    bilan.push({
      regle: regle.code,
      statut: resultat.statut,
      ...(resultat.message ? { message: resultat.message } : {}),
    });
  }
  const statut = erreurs.length > 0 ? "erreur" : "traite";
  await db.evenementMetier.update({
    where: { id: evenement.id },
    data: {
      statutTraitement: statut,
      traiteLe: new Date(),
      erreur: erreurs.length > 0 ? erreurs.join(" | ").slice(0, 2000) : null,
    },
  });
  return { evenementId, statut, declenchements: bilan };
}

/**
 * Reprise par le cron ou Windmill : événements `a_traiter`, puis `erreur`
 * (les plus anciens d'abord), dans la limite donnée.
 */
export async function executerEnAttente(
  options: { limite?: number; requete?: ContexteAcces["requete"]; rejouerErreurs?: boolean } = {},
): Promise<BilanExecution> {
  const limite = Math.min(Math.max(options.limite ?? 100, 1), 500);
  const db = dbPour(contexteMoteur(options.requete));
  const statuts =
    options.rejouerErreurs === false
      ? ["a_traiter" as const]
      : ["a_traiter" as const, "erreur" as const];
  const evenements = await db.evenementMetier.findMany({
    where: { statutTraitement: { in: statuts } },
    orderBy: [{ statutTraitement: "asc" }, { survenuLe: "asc" }, { createdAt: "asc" }],
    select: { id: true },
    take: limite,
  });
  const bilan: BilanExecution = {
    evenements: evenements.length,
    traites: 0,
    erreurs: 0,
    crees: 0,
    ignores: 0,
  };
  for (const e of evenements) {
    const r = await traiterEvenement(e.id, { requete: options.requete });
    if (r.statut === "traite") bilan.traites += 1;
    else if (r.statut === "erreur") bilan.erreurs += 1;
    for (const d of r.declenchements) {
      if (d.statut === "cree") bilan.crees += 1;
      else if (d.statut.startsWith("ignore")) bilan.ignores += 1;
    }
  }
  return bilan;
}

export type EvenementInterne = {
  type: Extract<
    TypeEvenement,
    "societe_creee" | "mandat_fiduciaire_nouveau" | "audit_securite_realise"
  >;
  clientId: string;
  /** Clé d'idempotence, ex. `client:<id>:societe_creee`. */
  cleExterne: string;
  donnees: Record<string, unknown>;
  survenuLe?: Date;
};

/**
 * Événement né dans la web-app (société créée, mandat fiduciaire actif, audit
 * réalisé) : enregistré par l'acteur système avec la source `webapp`, puis
 * traité tout de suite. Idempotent par clé externe. À appeler après la
 * transaction utilisateur qui a provoqué l'événement, jamais dedans.
 */
export async function emettreEvenementInterne(
  evenement: EvenementInterne,
  options: { requete?: ContexteAcces["requete"] } = {},
): Promise<{ evenementId: string; nouveau: boolean; bilan?: BilanEvenement }> {
  const validation = validerDonnees(evenement.type, evenement.donnees);
  if (!validation.ok) {
    throw new Error(
      `Événement interne ${evenement.type} invalide : ${JSON.stringify(validation.erreurs)}`,
    );
  }
  const ctx = contexteMoteur(options.requete);
  const db = dbPour(ctx);
  const existant = await db.evenementMetier.findUnique({
    where: { source_cleExterne: { source: "webapp", cleExterne: evenement.cleExterne } },
    select: { id: true },
  });
  if (existant) {
    return { evenementId: existant.id, nouveau: false };
  }
  const entite = await db.entite.findUnique({
    where: { code: ENTITE_SOURCE_PAR_TYPE[evenement.type] },
    select: { id: true },
  });
  if (!entite) throw new Error("Entité source introuvable");
  const cree = await db.evenementMetier.create({
    data: {
      type: evenement.type,
      clientId: evenement.clientId,
      entiteSourceId: entite.id,
      source: "webapp",
      cleExterne: evenement.cleExterne,
      donnees: validation.donnees as object,
      survenuLe: evenement.survenuLe ?? new Date(),
    },
    select: { id: true },
  });
  const bilan = await traiterEvenement(cree.id, { requete: options.requete });
  return { evenementId: cree.id, nouveau: true, bilan };
}
