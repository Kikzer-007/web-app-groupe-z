import "server-only";
import { randomUUID } from "node:crypto";
import type { TypeEvenement } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbContextuel } from "@/lib/db";
import { cleSaisie, ENTITE_SOURCE_PAR_TYPE } from "./evenements";
import { traiterEvenement, type BilanEvenement } from "./executer";
import type { CodeRegle, Parametres } from "./parametres";
import { dateSurvenue, lireDonneesFormulaire, typesSaisissablesPour } from "./saisie";

/**
 * Événements et règles côté écrans (phase 3, étape 3), sous RLS :
 * - signalement d'un événement depuis la fiche (`evenement.saisir`, entité
 *   source du type parmi celles du collaborateur, source `saisie`) puis
 *   traitement immédiat par le moteur ;
 * - liste des événements d'un client avec leurs déclenchements ;
 * - règles d'automatisation : liste avec compteurs, détail, seuils, activation
 *   (`regle.gerer`, politique RLS `regle_ecriture`).
 */

const INCLUSION_DECLENCHEMENT = {
  regle: {
    select: { code: true, libelle: true, action: true, entiteCible: { select: { code: true } } },
  },
} as const;

export async function chargerEvenementsClient(db: DbContextuel, clientId: string) {
  return db.evenementMetier.findMany({
    where: { clientId },
    include: {
      entiteSource: { select: { code: true } },
      saisiPar: { select: { id: true, prenom: true, nom: true } },
      declenchements: { include: INCLUSION_DECLENCHEMENT, orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ survenuLe: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
}

export type EvenementCharge = Awaited<ReturnType<typeof chargerEvenementsClient>>[number];

export type ResultatSignalement =
  | { ok: true; evenementId: string; bilan: BilanEvenement }
  | { ok: false; erreur: string; erreurs?: Record<string, string> };

/** Signale un événement depuis la fiche : validation, insertion sous RLS, puis moteur. */
export async function signalerEvenement(
  utilisateur: UtilisateurConnecte,
  saisie: { clientId: string; type: TypeEvenement; formData: FormData },
): Promise<ResultatSignalement> {
  if (!typesSaisissablesPour(utilisateur.entites).includes(saisie.type)) {
    return { ok: false, erreur: "Ce type d'événement n'est pas signalé par votre entité." };
  }
  const lecture = lireDonneesFormulaire(saisie.type, saisie.formData);
  if (!lecture.ok) {
    const [champ, message] = Object.entries(lecture.erreurs)[0] ?? ["", "Saisie invalide."];
    return {
      ok: false,
      erreur: `${champ ? `${champ} : ` : ""}${message}`,
      erreurs: lecture.erreurs,
    };
  }
  const cree = await transactionPour(utilisateur.contexte, async (tx) => {
    const client = await tx.client.findUnique({
      where: { id: saisie.clientId },
      select: { id: true, statut: true },
    });
    if (!client || client.statut === "efface") {
      return null;
    }
    const entite = await tx.entite.findUniqueOrThrow({
      where: { code: ENTITE_SOURCE_PAR_TYPE[saisie.type] },
      select: { id: true },
    });
    return tx.evenementMetier.create({
      data: {
        type: saisie.type,
        clientId: client.id,
        entiteSourceId: entite.id,
        source: "saisie",
        cleExterne: cleSaisie(randomUUID()),
        donnees: lecture.donnees as object,
        survenuLe: dateSurvenue(saisie.type, lecture.donnees, new Date()),
        saisiParId: utilisateur.id,
      },
      select: { id: true },
    });
  });
  if (!cree) {
    return { ok: false, erreur: "Client introuvable." };
  }
  const bilan = await traiterEvenement(cree.id, { requete: utilisateur.contexte.requete });
  return { ok: true, evenementId: cree.id, bilan };
}

/** Phrase de retour après un signalement : ce que le moteur a fait. */
export function resumerBilan(bilan: BilanEvenement): string {
  const crees = bilan.declenchements.filter((d) => d.statut === "cree").length;
  const ignores = bilan.declenchements.filter((d) => d.statut.startsWith("ignore")).length;
  const erreurs = bilan.declenchements.filter((d) => d.statut === "erreur").length;
  const parties = [
    crees > 0 ? `${crees} règle${crees > 1 ? "s" : ""} déclenchée${crees > 1 ? "s" : ""}` : null,
    ignores > 0 ? `${ignores} ignorée${ignores > 1 ? "s" : ""}` : null,
    erreurs > 0 ? `${erreurs} en erreur` : null,
  ].filter(Boolean);
  return `Événement enregistré${parties.length ? ` : ${parties.join(", ")}` : ", aucune règle concernée"}.`;
}

/** Règles avec compteurs de déclenchements (30 jours, total) et dernier déclenchement. */
export async function chargerRegles(db: DbContextuel) {
  const depuis = new Date();
  depuis.setUTCDate(depuis.getUTCDate() - 30);
  const [regles, recents, totaux, derniers] = await Promise.all([
    db.regle.findMany({
      include: {
        entiteSource: { select: { code: true } },
        entiteCible: { select: { code: true } },
        modifieePar: { select: { prenom: true, nom: true } },
      },
      orderBy: [{ ordre: "asc" }, { code: "asc" }],
    }),
    db.declenchementRegle.groupBy({
      by: ["regleId"],
      where: { statut: "cree", createdAt: { gte: depuis } },
      _count: { _all: true },
    }),
    db.declenchementRegle.groupBy({
      by: ["regleId"],
      where: { statut: "cree" },
      _count: { _all: true },
    }),
    db.declenchementRegle.groupBy({
      by: ["regleId"],
      _max: { createdAt: true },
    }),
  ]);
  const parRegle = <T extends { regleId: string }>(lignes: T[]) =>
    new Map(lignes.map((l) => [l.regleId, l]));
  const r30 = parRegle(recents);
  const rTot = parRegle(totaux);
  const rMax = parRegle(derniers);
  return regles.map((r) => ({
    ...r,
    declenchements30Jours: r30.get(r.id)?._count._all ?? 0,
    declenchementsTotal: rTot.get(r.id)?._count._all ?? 0,
    dernierDeclenchement: rMax.get(r.id)?._max.createdAt ?? null,
  }));
}

export type RegleChargee = Awaited<ReturnType<typeof chargerRegles>>[number];

/** Une règle et ses derniers déclenchements (client, événement, statut, détails). */
export async function chargerRegle(db: DbContextuel, code: string, limite = 50) {
  const regle = await db.regle.findUnique({
    where: { code },
    include: {
      entiteSource: { select: { code: true } },
      entiteCible: { select: { code: true } },
      modifieePar: { select: { prenom: true, nom: true } },
    },
  });
  if (!regle) return null;
  const declenchements = await db.declenchementRegle.findMany({
    where: { regleId: regle.id },
    include: {
      client: { select: { id: true, numeroGroupe: true, nom: true } },
      evenement: { select: { id: true, type: true, donnees: true, survenuLe: true, source: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limite,
  });
  return { regle, declenchements };
}

export type ResultatRegle = { ok: true } | { ok: false; erreur: string };

export async function modifierParametresRegle(
  utilisateur: UtilisateurConnecte,
  code: CodeRegle,
  parametres: Parametres<CodeRegle>,
): Promise<ResultatRegle> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const regle = await tx.regle.findUnique({ where: { code }, select: { id: true } });
    if (!regle) return { ok: false, erreur: "Règle introuvable." };
    await tx.regle.update({
      where: { id: regle.id },
      data: { parametres: parametres as object, modifieeParId: utilisateur.id },
    });
    return { ok: true };
  });
}

export async function activerRegle(
  utilisateur: UtilisateurConnecte,
  code: string,
  active: boolean,
): Promise<ResultatRegle> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const regle = await tx.regle.findUnique({ where: { code }, select: { id: true } });
    if (!regle) return { ok: false, erreur: "Règle introuvable." };
    await tx.regle.update({
      where: { id: regle.id },
      data: { active, modifieeParId: utilisateur.id },
    });
    return { ok: true };
  });
}
