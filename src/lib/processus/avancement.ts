import { z } from "zod";
import type { TacheStatut } from "@/generated/prisma/enums";

/**
 * Avancement des processus (FMS lot 2, étape 2.4, écran 5) : « qui en est
 * où ». Une ligne par processus, une colonne par étape du modèle, une
 * pastille par état. Fonctions pures, testées dans tests/unit/processus-avancement.test.ts.
 */

export const ETATS_ETAPE = [
  "fait",
  "en_cours",
  "a_faire",
  "en_retard",
  "chez_client",
  "en_attente",
  "annulee",
  "absente",
] as const;
export type EtatEtape = (typeof ETATS_ETAPE)[number];

export const LIBELLES_ETAT_ETAPE: Readonly<Record<EtatEtape, string>> = {
  fait: "Fait",
  en_cours: "En cours",
  a_faire: "À faire",
  en_retard: "En retard",
  chez_client: "Chez le client",
  en_attente: "En attente",
  annulee: "Annulée",
  absente: "Non prévue",
};

/** Lettre courte de la pastille (la couleur ne porte jamais seule l'information). */
export const SIGLES_ETAT_ETAPE: Readonly<Record<EtatEtape, string>> = {
  fait: "✓",
  en_cours: "…",
  a_faire: "○",
  en_retard: "!",
  chez_client: "C",
  en_attente: "⏸",
  annulee: "×",
  absente: "–",
};

/** État d'une étape d'un processus : sa tâche (absente si l'étape n'a pas été créée). */
export function etatEtape(
  tache: { statut: TacheStatut; echeance: Date | null } | undefined,
  aujourdhui: Date,
): EtatEtape {
  if (!tache) return "absente";
  switch (tache.statut) {
    case "terminee":
      return "fait";
    case "annulee":
      return "annulee";
    case "attente_client":
      return "chez_client";
    case "en_attente":
      return "en_attente";
    case "a_faire":
    case "en_cours":
      if (tache.echeance && tache.echeance.getTime() < aujourdhui.getTime()) return "en_retard";
      return tache.statut;
  }
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const facultatif = <T extends z.ZodType>(schema: T) =>
  z.preprocess(vide, schema.optional()).catch(undefined);

/** Filtres de l'écran et de l'export ; une valeur invalide est ignorée. */
export const schemaFiltresAvancement = z.object({
  modele: facultatif(z.uuid()),
  periode: facultatif(z.string().regex(/^\d{4}(-\d{2}|-T[1-4]|-S[12]|-\d{2}-\d{2})?$/)),
  responsable: facultatif(z.uuid()),
  /** « tous » : terminés et annulés compris ; sinon les processus en cours. */
  statut: facultatif(z.literal("tous")),
  retard: facultatif(z.literal("1")),
});
export type FiltresAvancement = z.infer<typeof schemaFiltresAvancement>;

export function lireFiltresAvancement(
  parametres: URLSearchParams | Record<string, string | string[] | undefined>,
): FiltresAvancement {
  const brut =
    parametres instanceof URLSearchParams
      ? Object.fromEntries(parametres)
      : Object.fromEntries(
          Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  return schemaFiltresAvancement.parse(brut);
}

export function parametresAvancement(filtres: FiltresAvancement): Record<string, string> {
  return Object.fromEntries(
    Object.entries(filtres).filter((e): e is [string, string] => typeof e[1] === "string"),
  );
}

/** Tâches closes / total, en ignorant les étapes non prévues. */
export function compterAvancement(etats: readonly EtatEtape[]): { faites: number; total: number } {
  const prevues = etats.filter((e) => e !== "absente");
  return {
    faites: prevues.filter((e) => e === "fait" || e === "annulee").length,
    total: prevues.length,
  };
}
