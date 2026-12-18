import { z } from "zod";
import type { TacheStatut } from "@/generated/prisma/enums";
import { estEchue, STATUTS_TACHE, type TacheTriable } from "./regles";

/**
 * Vues et filtres de « Mes tâches » (FMS lot 2, étape 2.2) : liste, tableau,
 * charge par personne, calendrier. Fonctions pures, testées dans
 * tests/unit/taches-vues.test.ts.
 */

export const VUES_TACHES = ["liste", "tableau", "personne", "calendrier"] as const;
export type VueTaches = (typeof VUES_TACHES)[number];
export const LIBELLES_VUE: Readonly<Record<VueTaches, string>> = {
  liste: "Liste",
  tableau: "Tableau",
  personne: "Par personne",
  calendrier: "Calendrier",
};
/** Cookie qui mémorise la dernière vue choisie. */
export const COOKIE_VUE_TACHES = "taches_vue";

export const PORTEES = ["miennes", "confiees", "equipe", "toutes"] as const;
export type Portee = (typeof PORTEES)[number];
export const LIBELLES_PORTEE: Readonly<Record<Portee, string>> = {
  miennes: "Mes tâches",
  confiees: "Confiées à d'autres",
  equipe: "Mon équipe",
  toutes: "Toutes celles que je vois",
};

/** Colonnes du tableau ; les annulées n'y figurent pas, les terminées des 14 derniers jours oui. */
export const COLONNES_TABLEAU = [
  "a_faire",
  "en_cours",
  "attente_client",
  "en_attente",
  "terminee",
] as const satisfies readonly TacheStatut[];
export const JOURS_TERMINEES_TABLEAU = 14;

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const facultatif = <T extends z.ZodType>(schema: T) => z.preprocess(vide, schema.optional());

/** Filtres lus dans l'URL ; une valeur invalide est ignorée plutôt que refusée. */
export const schemaFiltresTaches = z.object({
  vue: facultatif(z.enum(VUES_TACHES)).catch(undefined),
  portee: facultatif(z.enum(PORTEES)).catch(undefined),
  entite: facultatif(z.enum(["courtage", "fiduciaire", "informatique"])).catch(undefined),
  responsable: facultatif(z.uuid()).catch(undefined),
  client: facultatif(
    z
      .string()
      .trim()
      .regex(/^(z-?)?\d{1,6}$/i)
      .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`),
  ).catch(undefined),
  mandat: facultatif(
    z
      .string()
      .trim()
      .regex(/^(m-?)?\d{1,6}$/i)
      .transform((v) => `M-${v.replace(/^m-?/i, "").padStart(6, "0")}`),
  ).catch(undefined),
  /** Tâches d'un processus (lien depuis la fiche du mandat, étape 2.3). */
  processus: facultatif(z.uuid()).catch(undefined),
  statut: facultatif(z.enum(STATUTS_TACHE)).catch(undefined),
  retard: facultatif(z.literal("1")).catch(undefined),
  mois: facultatif(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).catch(undefined),
});
export type FiltresTaches = z.infer<typeof schemaFiltresTaches>;

export function lireFiltresTaches(
  parametres: URLSearchParams | Record<string, string | string[] | undefined>,
): FiltresTaches {
  const brut =
    parametres instanceof URLSearchParams
      ? Object.fromEntries(parametres)
      : Object.fromEntries(
          Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  return schemaFiltresTaches.parse(brut);
}

/** Portée effective : « par personne » regarde l'équipe par défaut, les autres vues mes tâches. */
export function porteeEffective(filtres: FiltresTaches, vue: VueTaches): Portee {
  return filtres.portee ?? (vue === "personne" ? "equipe" : "miennes");
}

/** Vrai si l'utilisateur a restreint ou élargi la liste par défaut. */
export function filtresActifs(filtres: FiltresTaches): boolean {
  return Boolean(
    (filtres.portee && filtres.portee !== "miennes") ||
    filtres.entite ||
    filtres.responsable ||
    filtres.client ||
    filtres.mandat ||
    filtres.processus ||
    filtres.statut ||
    filtres.retard,
  );
}

/** Paramètres d'URL des filtres (sans la vue), pour les liens, le retour et l'export. */
export function parametresFiltres(filtres: FiltresTaches): Record<string, string> {
  const sortie: Record<string, string> = {};
  for (const cle of [
    "portee",
    "entite",
    "responsable",
    "client",
    "mandat",
    "processus",
    "statut",
    "retard",
    "mois",
  ] as const) {
    const valeur = filtres[cle];
    if (valeur) {
      sortie[cle] = valeur;
    }
  }
  return sortie;
}

export function urlTaches(vue: VueTaches, filtres: FiltresTaches): string {
  const q = new URLSearchParams({ vue, ...parametresFiltres(filtres) });
  return `/taches?${q.toString()}`;
}

const JOUR_MS = 86_400_000;

/** Lundi de la semaine d'une date à minuit UTC. */
export function debutSemaine(date: Date): Date {
  const decalage = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - decalage * JOUR_MS);
}

export type TacheCharge = TacheTriable & {
  responsable: { id: string; prenom: string; nom: string } | null;
  dureePrevueMinutes: number | null;
};

export type LigneCharge = {
  responsable: { id: string; prenom: string; nom: string };
  ouvertes: number;
  enRetard: number;
  chezClient: number;
  enAttente: number;
  sansDuree: number;
  /** Minutes prévues des tâches en retard. */
  minutesEnRetard: number;
  /** Minutes prévues par semaine, à partir de la semaine courante. */
  minutesParSemaine: number[];
  /** Minutes prévues des tâches sans échéance. */
  minutesSansEcheance: number;
};

/**
 * Charge par personne : tâches non closes regroupées par responsable, temps
 * prévu par semaine d'échéance (`semaines` semaines dès la semaine courante),
 * en retard et sans échéance à part. Les tâches au-delà de l'horizon ne
 * comptent que dans « ouvertes ».
 */
export function chargeParPersonne(
  taches: readonly TacheCharge[],
  aujourdhui: Date,
  semaines = 4,
): LigneCharge[] {
  const lundi = debutSemaine(aujourdhui);
  const lignes = new Map<string, LigneCharge>();
  for (const t of taches) {
    if (!t.responsable || t.statut === "terminee" || t.statut === "annulee") {
      continue;
    }
    let ligne = lignes.get(t.responsable.id);
    if (!ligne) {
      ligne = {
        responsable: t.responsable,
        ouvertes: 0,
        enRetard: 0,
        chezClient: 0,
        enAttente: 0,
        sansDuree: 0,
        minutesEnRetard: 0,
        minutesParSemaine: Array.from({ length: semaines }, () => 0),
        minutesSansEcheance: 0,
      };
      lignes.set(t.responsable.id, ligne);
    }
    const minutes = t.dureePrevueMinutes ?? 0;
    ligne.ouvertes += 1;
    if (t.statut === "attente_client") ligne.chezClient += 1;
    if (t.statut === "en_attente") ligne.enAttente += 1;
    if (!t.dureePrevueMinutes) ligne.sansDuree += 1;
    if (estEchue(t, aujourdhui)) {
      ligne.enRetard += 1;
      ligne.minutesEnRetard += minutes;
    } else if (!t.echeance) {
      ligne.minutesSansEcheance += minutes;
    } else {
      const index = Math.floor((t.echeance.getTime() - lundi.getTime()) / (7 * JOUR_MS));
      if (index >= 0 && index < semaines) {
        ligne.minutesParSemaine[index]! += minutes;
      } else if (index < 0) {
        // Échéance passée mais tâche hors retard (chez le client, en attente) : semaine courante.
        ligne.minutesParSemaine[0]! += minutes;
      }
    }
  }
  return [...lignes.values()].sort(
    (a, b) =>
      a.responsable.nom.localeCompare(b.responsable.nom, "fr") ||
      a.responsable.prenom.localeCompare(b.responsable.prenom, "fr"),
  );
}

/** Lundis des `semaines` semaines affichées. */
export function semainesAffichees(aujourdhui: Date, semaines = 4): Date[] {
  const lundi = debutSemaine(aujourdhui);
  return Array.from({ length: semaines }, (_, i) => new Date(lundi.getTime() + i * 7 * JOUR_MS));
}

/** Heures lisibles d'un total de minutes (« 7,5 h », « — » si nul). */
export function heures(minutes: number): string {
  if (minutes === 0) return "—";
  return `${String(Math.round((minutes / 60) * 100) / 100).replace(".", ",")} h`;
}
