import { z } from "zod";
import type { ActiviteType, Priorite, TacheStatut } from "@/generated/prisma/enums";

/**
 * Activités et tâches (phase 1, étape 6) : listes métier, saisies zod,
 * transitions de statut et ordre d'affichage. Fonctions pures, testées dans
 * tests/unit/taches.test.ts.
 */

export const TYPES_ACTIVITE = [
  "note",
  "appel",
  "courriel",
  "rendez_vous",
  "courrier",
  "autre",
] as const satisfies readonly ActiviteType[];

export const LIBELLES_TYPE_ACTIVITE: Readonly<Record<ActiviteType, string>> = {
  note: "Note",
  appel: "Appel",
  courriel: "Courriel",
  rendez_vous: "Rendez-vous",
  courrier: "Courrier",
  autre: "Autre",
};

export const PRIORITES = ["basse", "normale", "haute"] as const satisfies readonly Priorite[];
export const LIBELLES_PRIORITE: Readonly<Record<Priorite, string>> = {
  basse: "Basse",
  normale: "Normale",
  haute: "Haute",
};

export const STATUTS_TACHE = [
  "a_faire",
  "en_cours",
  "en_attente",
  "attente_client",
  "terminee",
  "annulee",
] as const satisfies readonly TacheStatut[];
export const LIBELLES_STATUT_TACHE: Readonly<Record<TacheStatut, string>> = {
  a_faire: "À faire",
  en_cours: "En cours",
  en_attente: "En attente",
  attente_client: "Chez le client",
  terminee: "Terminée",
  annulee: "Annulée",
};

/**
 * Statuts « ouverts » de _Mes tâches_ : la tâche est à traiter (par moi ou en
 * attente du client). Une tâche « en attente » d'autres tâches n'y figure pas.
 */
export const STATUTS_OUVERTS: readonly TacheStatut[] = ["a_faire", "en_cours", "attente_client"];
/** Toute tâche non close, bloquées comprises. */
export const STATUTS_NON_CLOS: readonly TacheStatut[] = [...STATUTS_OUVERTS, "en_attente"];
/** Seules ces tâches comptent dans le retard du collaborateur. */
const STATUTS_EN_RETARD_POSSIBLE: readonly TacheStatut[] = ["a_faire", "en_cours"];

export function estClose(statut: TacheStatut): boolean {
  return statut === "terminee" || statut === "annulee";
}

/**
 * Transitions manuelles. « En attente » est posé et levé par la base (tâches
 * bloquantes) : on ne peut qu'annuler une tâche bloquée.
 */
const TRANSITIONS: Readonly<Record<TacheStatut, readonly TacheStatut[]>> = {
  a_faire: ["en_cours", "attente_client", "terminee", "annulee"],
  en_cours: ["attente_client", "terminee", "annulee", "a_faire"],
  attente_client: ["en_cours", "terminee", "annulee"],
  en_attente: ["annulee"],
  terminee: ["a_faire"],
  annulee: ["a_faire"],
};

export function transitionTacheAutorisee(de: TacheStatut, vers: TacheStatut): boolean {
  return TRANSITIONS[de].includes(vers);
}

/** Libellé du bouton qui mène de `de` vers `vers`. */
export function libelleTransition(de: TacheStatut, vers: TacheStatut): string {
  switch (vers) {
    case "a_faire":
      return estClose(de) ? "Réouvrir" : "Remettre à faire";
    case "en_cours":
      return de === "attente_client" ? "Reprendre" : "Commencer";
    case "attente_client":
      return "Attendre le client";
    case "en_attente":
      return "Mettre en attente";
    case "terminee":
      return "Terminer";
    case "annulee":
      return "Annuler";
  }
}

export function transitionsDepuis(statut: TacheStatut): readonly TacheStatut[] {
  return TRANSITIONS[statut];
}

/** Jours entiers depuis `depuis` (attente du client), jamais négatif. */
export function joursDepuis(depuis: Date, maintenant: Date): number {
  return Math.max(0, Math.floor((maintenant.getTime() - depuis.getTime()) / 86_400_000));
}

/** Ajoute des jours ouvrables (lundi à vendredi) à une date à minuit UTC ; miroir de la fonction SQL. */
export function ajouterJoursOuvrables(depart: Date, jours: number): Date {
  const jour = new Date(depart.getTime());
  let reste = Math.max(0, jours);
  while (reste > 0) {
    jour.setUTCDate(jour.getUTCDate() + 1);
    const j = jour.getUTCDay();
    if (j !== 0 && j !== 6) {
      reste -= 1;
    }
  }
  return jour;
}

/**
 * Durée saisie en heures : « 1,5 », « 1.25 », « 1:30 », « 1 h 30 », « 45 min ».
 * Renvoie des minutes, multiple de 15, ou null si la saisie est invalide.
 */
export function lireDuree(saisie: string): number | null {
  const v = saisie.trim().toLowerCase().replace(/\s+/g, " ");
  let minutes: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,3})(?:[.,](\d{1,2}))?(?: ?h(?:eures?)?)?$/.exec(v))) {
    minutes = Math.round(Number(`${m[1]}.${m[2] ?? "0"}`) * 60);
  } else if ((m = /^(\d{1,3}) ?(?::|h) ?(\d{1,2})(?: ?min)?$/.exec(v))) {
    const mm = Number(m[2]);
    minutes = mm < 60 ? Number(m[1]) * 60 + mm : null;
  } else if ((m = /^(\d{1,4}) ?min(?:utes?)?$/.exec(v))) {
    minutes = Number(m[1]);
  }
  if (minutes === null || minutes <= 0 || minutes % 15 !== 0 || minutes > 999 * 60) {
    return null;
  }
  return minutes;
}

/** 90 → « 1 h 30 », 45 → « 45 min », 120 → « 2 h ». */
export function formaterDuree(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** 90 → « 1,5 » : valeur d'un champ de durée. */
export function dureeEnHeures(minutes: number): string {
  return String(minutes / 60).replace(".", ",");
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;

/** « 2026-12-08 » (champ date) ou « 08.12.2026 » → Date à minuit UTC (colonne `date`). */
export const dateJour = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    const ch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v);
    const [a, m, j] = iso ? [iso[1], iso[2], iso[3]] : ch ? [ch[3], ch[2], ch[1]] : [];
    const date = a && m && j ? new Date(`${a}-${m}-${j}T00:00:00Z`) : null;
    if (
      !date ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== `${a}-${m}-${j}`
    ) {
      ctx.addIssue({ code: "custom", message: "Date invalide (JJ.MM.AAAA)" });
      return z.NEVER;
    }
    return date;
  });

/**
 * Convertit une saisie `datetime-local` (« 2026-12-08T14:30 », heure de Zurich)
 * en instant UTC, sans bibliothèque : on part de l'heure lue comme UTC, puis
 * on corrige du décalage que Zurich affiche à cet instant.
 */
export function depuisHeureZurich(saisie: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(saisie.trim());
  if (!m) {
    return null;
  }
  const naive = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}Z`);
  if (Number.isNaN(naive.getTime())) {
    return null;
  }
  const decalage = (instant: Date) => {
    const parties = new Intl.DateTimeFormat("fr-CH", {
      timeZone: "Europe/Zurich",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(instant);
    const lire = (t: string) => parties.find((p) => p.type === t)?.value ?? "00";
    const local = new Date(
      `${lire("year")}-${lire("month")}-${lire("day")}T${lire("hour")}:${lire("minute")}:${lire("second")}Z`,
    );
    return local.getTime() - instant.getTime();
  };
  // Deux itérations suffisent (changement d'heure compris).
  let instant = new Date(naive.getTime() - decalage(naive));
  instant = new Date(naive.getTime() - decalage(instant));
  return instant;
}

const dateHeure = z.preprocess(
  vide,
  z
    .string()
    .transform((v, ctx) => {
      const d = depuisHeureZurich(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: "Date et heure invalides" });
        return z.NEVER;
      }
      return d;
    })
    .optional(),
);

const duree = z.string().transform((v, ctx) => {
  const minutes = lireDuree(v);
  if (minutes === null) {
    ctx.addIssue({
      code: "custom",
      message: "Durée en heures, au quart d'heure (ex. 1,5 ou 1:30)",
    });
    return z.NEVER;
  }
  return minutes;
});

export const schemaActivite = z.object({
  clientId: z.uuid(),
  type: z.enum(TYPES_ACTIVITE),
  titre: z.string().trim().min(1, "Titre obligatoire").max(200, "Titre : 200 caractères au plus"),
  contenu: z.preprocess(vide, z.string().trim().max(5000).optional()),
  /** Absente : maintenant. */
  date: dateHeure,
  /** Vide : activité groupe, visible par tout collaborateur du client. */
  entite: z.preprocess(vide, z.enum(ENTITES).optional()),
});
export type SaisieActivite = z.infer<typeof schemaActivite>;

export const schemaTache = z.object({
  clientId: z.preprocess(vide, z.uuid().optional()),
  /** N° groupe saisi à la main depuis « Mes tâches » (Z-000123 ou 123). */
  clientNumero: z.preprocess(
    vide,
    z
      .string()
      .trim()
      .regex(/^(z-?)?\d{1,6}$/i, "Indiquez le numéro groupe du client (ex. Z-000123)")
      .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`)
      .optional(),
  ),
  /** « Créer une suite » (TAC-02) : le mandat de la tâche d'origine. */
  mandatId: z.preprocess(vide, z.uuid().optional()),
  entite: z.preprocess(vide, z.enum(ENTITES).optional()),
  titre: z.string().trim().min(1, "Titre obligatoire").max(200, "Titre : 200 caractères au plus"),
  description: z.preprocess(vide, z.string().trim().max(5000).optional()),
  echeance: z.preprocess(vide, dateJour.optional()),
  priorite: z.enum(PRIORITES).default("normale"),
  /** Absent : l'auteur est responsable. */
  responsableId: z.preprocess(vide, z.uuid().optional()),
  dureePrevue: z.preprocess(vide, duree.optional()),
});
export type SaisieTache = z.infer<typeof schemaTache>;

/** Modification depuis la fiche d'une tâche ; une valeur vide efface le champ. */
export const schemaModificationTache = z.object({
  tacheId: z.uuid(),
  titre: z.string().trim().min(1, "Titre obligatoire").max(200, "Titre : 200 caractères au plus"),
  description: z.preprocess(vide, z.string().trim().max(5000).optional()),
  echeance: z.preprocess(vide, dateJour.optional()),
  priorite: z.enum(PRIORITES),
  responsableId: z.uuid("Responsable obligatoire"),
  dureePrevue: z.preprocess(vide, duree.optional()),
  delaiDeblocage: z.preprocess(
    vide,
    z.coerce
      .number("Délai en jours ouvrables")
      .int("Délai en jours entiers")
      .min(0, "Délai : 0 jour au moins")
      .max(365, "Délai : 365 jours au plus")
      .optional(),
  ),
});
export type SaisieModificationTache = z.infer<typeof schemaModificationTache>;

export const schemaDependance = z.object({
  tacheId: z.uuid(),
  bloqueeParId: z.uuid("Choisissez la tâche qui bloque celle-ci"),
});
export type SaisieDependance = z.infer<typeof schemaDependance>;

export const schemaRetraitDependance = z.object({ dependanceId: z.uuid() });

const texteCommentaire = z
  .string()
  .trim()
  .min(1, "Commentaire vide")
  .max(5000, "Commentaire : 5000 caractères au plus");
export const schemaCommentaire = z.object({ tacheId: z.uuid(), texte: texteCommentaire });
export type SaisieCommentaire = z.infer<typeof schemaCommentaire>;
export const schemaModificationCommentaire = z.object({
  commentaireId: z.uuid(),
  texte: texteCommentaire,
});
export const schemaSuppressionCommentaire = z.object({ commentaireId: z.uuid() });

/** Un commentaire se modifie ou s'efface pendant 15 minutes (contrôlé aussi en base). */
export const DELAI_COMMENTAIRE_MS = 15 * 60 * 1000;
export function commentaireModifiable(
  commentaire: { auteurId: string; createdAt: Date },
  utilisateurId: string,
  maintenant: Date,
): boolean {
  return (
    commentaire.auteurId === utilisateurId &&
    maintenant.getTime() - commentaire.createdAt.getTime() < DELAI_COMMENTAIRE_MS
  );
}

export const schemaChangementStatut = z.object({
  tacheId: z.uuid(),
  statut: z.enum(STATUTS_TACHE),
});
export type SaisieChangementStatut = z.infer<typeof schemaChangementStatut>;

/** Chemin de retour après une action (relatif, sans hôte). */
export const schemaRetour = z
  .string()
  .regex(/^\/(?!\/)[\w\-./?=&%]*$/)
  .catch("/taches");

export type TacheTriable = {
  echeance?: Date | null;
  priorite: Priorite;
  statut: TacheStatut;
  createdAt: Date;
};

/** Date du jour (Europe/Zurich) à minuit UTC, comparable aux colonnes `date`. */
export function aujourdhuiUtc(maintenant: Date = new Date()): Date {
  const parties = new Intl.DateTimeFormat("fr-CH", {
    timeZone: "Europe/Zurich",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(maintenant);
  const lire = (type: string) => parties.find((p) => p.type === type)?.value ?? "";
  return new Date(`${lire("year")}-${lire("month")}-${lire("day")}T00:00:00Z`);
}

export function estEchue(tache: TacheTriable, aujourdhui: Date): boolean {
  return (
    STATUTS_EN_RETARD_POSSIBLE.includes(tache.statut) &&
    tache.echeance !== null &&
    tache.echeance !== undefined &&
    tache.echeance.getTime() < aujourdhui.getTime()
  );
}

const POIDS_PRIORITE: Record<Priorite, number> = { haute: 0, normale: 1, basse: 2 };

/** Échues en premier, puis par échéance croissante (sans échéance en dernier), priorité, ancienneté. */
export function trierTaches<T extends TacheTriable>(taches: readonly T[], aujourdhui: Date): T[] {
  return [...taches].sort((a, b) => {
    const ea = estEchue(a, aujourdhui) ? 0 : 1;
    const eb = estEchue(b, aujourdhui) ? 0 : 1;
    if (ea !== eb) return ea - eb;
    const da = a.echeance?.getTime() ?? Number.POSITIVE_INFINITY;
    const db = b.echeance?.getTime() ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    const pa = POIDS_PRIORITE[a.priorite];
    const pb = POIDS_PRIORITE[b.priorite];
    if (pa !== pb) return pa - pb;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}
