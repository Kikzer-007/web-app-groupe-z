import type { Priorite, TacheStatut } from "@/generated/prisma/enums";
import { estEchue, type TacheTriable } from "@/lib/taches/regles";

/**
 * Règles pures de l'accueil collaborateur : ce qui remonte en premier et
 * combien. Testées unitairement ; la page ne fait que les appliquer.
 */

/** « Derniers clients consultés » : au plus 8 fiches. */
export const LIMITE_DERNIERS_CLIENTS = 8;
/** « Mes tâches » sur l'accueil : au plus 10, le reste sur /taches. */
export const LIMITE_TACHES_ACCUEIL = 10;

export type LectureClient = { clientId: string; derniereLecture: Date };

/**
 * Ordonne des fiches selon la dernière lecture de l'utilisateur (la plus
 * récente d'abord), sans doublon, en ignorant les fiches effacées (nLPD) et
 * celles que la base ne retourne plus (RLS, affectation retirée).
 */
export function ordonnerDerniersClients<T extends { id: string; statut: string }>(
  lectures: readonly LectureClient[],
  clients: readonly T[],
  limite = LIMITE_DERNIERS_CLIENTS,
): T[] {
  const parId = new Map(clients.map((c) => [c.id, c]));
  const vus = new Set<string>();
  const resultat: T[] = [];
  for (const l of [...lectures].sort(
    (a, b) => b.derniereLecture.getTime() - a.derniereLecture.getTime(),
  )) {
    if (vus.has(l.clientId)) continue;
    vus.add(l.clientId);
    const client = parId.get(l.clientId);
    if (!client || client.statut === "efface") continue;
    resultat.push(client);
    if (resultat.length >= limite) break;
  }
  return resultat;
}

export type ResumeTaches = { ouvertes: number; echues: number; hautes: number };

/** Compte les tâches ouvertes, échues et de priorité haute : la phrase d'accroche de l'accueil. */
export function resumerTaches(
  taches: readonly (TacheTriable & { priorite: Priorite; statut: TacheStatut })[],
  aujourdhui: Date,
): ResumeTaches {
  let echues = 0;
  let hautes = 0;
  for (const t of taches) {
    if (estEchue(t, aujourdhui)) echues += 1;
    if (t.priorite === "haute") hautes += 1;
  }
  return { ouvertes: taches.length, echues, hautes };
}

/** « 3 tâches ouvertes, dont 1 échue » : accord et pluriel en français. */
export function phraseResume(resume: ResumeTaches): string {
  if (resume.ouvertes === 0) return "Aucune tâche ouverte.";
  const ouvertes = `${resume.ouvertes} tâche${resume.ouvertes > 1 ? "s" : ""} ouverte${resume.ouvertes > 1 ? "s" : ""}`;
  if (resume.echues === 0) return `${ouvertes}.`;
  return `${ouvertes}, dont ${resume.echues} échue${resume.echues > 1 ? "s" : ""}.`;
}
