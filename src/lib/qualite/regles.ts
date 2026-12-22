import { z } from "zod";
import { lireFiltresCockpit, TYPES_PERIODE, type Periode } from "@/lib/cockpit/regles";
import type {
  GraviteAnomalie,
  ReponsePoint,
  ResultatControle,
  StatutAnomalie,
} from "@/generated/prisma/enums";

/**
 * Qualité (FMS lot 5, étape 5.0 ; plan § 5.1, L5-1, L5-2) : listes de
 * contrôle et contrôle à quatre yeux. Les règles qui comptent (qui contrôle,
 * quand une tâche se termine) sont en base ; ici, la saisie et les libellés.
 */

export const LIBELLES_RESULTAT: Readonly<Record<ResultatControle, string>> = {
  valide: "Validé",
  a_corriger: "À corriger",
};

export const LIBELLES_REPONSE: Readonly<Record<ReponsePoint, string>> = {
  conforme: "Conforme",
  non_conforme: "Non conforme",
  sans_objet: "Sans objet",
};
export const REPONSES = ["conforme", "non_conforme", "sans_objet"] as const;

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const coche = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const schemaChecklist = z.object({
  checklistId: z.preprocess(vide, z.uuid().optional()),
  libelle: z
    .string()
    .trim()
    .min(1, "Libellé obligatoire")
    .max(120, "Libellé : 120 caractères au plus"),
  prestationId: z.preprocess(vide, z.uuid().optional()),
  /** Case à cocher : absente, la liste devient inactive (la création envoie « on »). */
  actif: coche,
});
export type SaisieChecklist = z.infer<typeof schemaChecklist>;

export const schemaPoint = z.object({
  checklistId: z.uuid(),
  pointId: z.preprocess(vide, z.uuid().optional()),
  libelle: z.string().trim().min(1, "Point obligatoire").max(300, "Point : 300 caractères au plus"),
  obligatoire: coche,
});
export type SaisiePoint = z.infer<typeof schemaPoint>;

export const schemaRetraitPoint = z.object({ checklistId: z.uuid(), pointId: z.uuid() });

export const schemaControle = z.object({
  tacheId: z.uuid(),
  resultat: z.enum(["valide", "a_corriger"], "Choisissez le résultat du contrôle"),
  commentaire: z.preprocess(
    vide,
    z.string().trim().max(2000, "Commentaire : 2 000 caractères au plus").optional(),
  ),
});

/** Réponses aux points, lues des champs `point-<id>` du formulaire. */
export function lireReponses(champs: Record<string, unknown>): Record<string, ReponsePoint> {
  const reponses: Record<string, ReponsePoint> = {};
  for (const [cle, valeur] of Object.entries(champs)) {
    const id = cle.startsWith("point-") ? cle.slice(6) : null;
    if (id && z.uuid().safeParse(id).success && REPONSES.includes(valeur as ReponsePoint)) {
      reponses[id] = valeur as ReponsePoint;
    }
  }
  return reponses;
}

/** Anomalie saisie avec un contrôle (étape 5.1) : une par point non conforme, une libre. */
export type SaisieAnomalie = { cause?: string; gravite?: GraviteAnomalie; description?: string };

export const LIBELLES_GRAVITE: Readonly<Record<GraviteAnomalie, string>> = {
  mineure: "Mineure",
  majeure: "Majeure",
};
export const LIBELLES_STATUT_ANOMALIE: Readonly<Record<StatutAnomalie, string>> = {
  ouverte: "Ouverte",
  corrigee: "Corrigée",
  acceptee: "Acceptée",
};

/**
 * Anomalies lues des champs `cause-<id>`, `gravite-<id>` et `description-<id>`
 * (id d'un point, ou « libre ») ; la base ne retient que celles des points
 * non conformes, et la libre si elle a une cause ou une description.
 */
export function lireAnomalies(champs: Record<string, unknown>): Record<string, SaisieAnomalie> {
  const anomalies: Record<string, SaisieAnomalie> = {};
  const cle = (id: string) => (anomalies[id] ??= {});
  for (const [nom, valeur] of Object.entries(champs)) {
    const m = /^(cause|gravite|description)-(libre|[0-9a-f-]{36})$/.exec(nom);
    if (!m || typeof valeur !== "string" || valeur.trim() === "") continue;
    const [, champ, id] = m as unknown as [string, "cause" | "gravite" | "description", string];
    if (id !== "libre" && !z.uuid().safeParse(id).success) continue;
    if (champ === "cause" && z.uuid().safeParse(valeur).success) cle(id).cause = valeur;
    if (champ === "gravite" && (valeur === "mineure" || valeur === "majeure")) {
      cle(id).gravite = valeur;
    }
    if (champ === "description") cle(id).description = valeur.trim().slice(0, 2000);
  }
  return anomalies;
}

export const schemaTraitementAnomalie = z.object({
  anomalieId: z.uuid(),
  statut: z.enum(["corrigee", "acceptee"], "Choisissez « corrigée » ou « acceptée »"),
});

export const schemaCause = z.object({
  causeId: z.preprocess(vide, z.uuid().optional()),
  libelle: z
    .string()
    .trim()
    .min(1, "Libellé obligatoire")
    .max(120, "Libellé : 120 caractères au plus"),
  ordre: z.coerce.number().int().min(0, "Ordre : 0 à 999").max(999, "Ordre : 0 à 999"),
  actif: coche,
});
export type SaisieCause = z.infer<typeof schemaCause>;

export const schemaControleRequis = z.object({
  tacheId: z.uuid(),
  controleRequis: coche,
  checklistId: z.preprocess(vide, z.uuid().optional()),
});

/** Où en est le contrôle d'une tâche « contrôle requis ». */
export type EtatControle = "a_demander" | "demande" | "a_corriger" | "valide";

export function etatControle(
  dernier: { resultat: ResultatControle; createdAt: Date } | null,
  demandeLe: Date | null,
  /** Travail repris depuis (étape 5.6) : un contrôle d'avant ne vaut plus. */
  perimeLe: Date | null = null,
): EtatControle {
  const vaut = dernier !== null && (perimeLe === null || dernier.createdAt > perimeLe);
  if (vaut && dernier.resultat === "valide") return "valide";
  if (demandeLe) return "demande";
  return dernier?.resultat === "a_corriger" ? "a_corriger" : "a_demander";
}

export const LIBELLES_ETAT: Readonly<Record<EtatControle, string>> = {
  a_demander: "Contrôle requis, pas encore demandé",
  demande: "Contrôle demandé",
  a_corriger: "À corriger, puis redemander le contrôle",
  valide: "Contrôle validé",
};

/** Messages des règles de la base, écrits pour l'utilisateur ; les autres restent génériques. */
const MESSAGES_BASE = [
  "Cette tâche demande un contrôle validé avant d'être terminée.",
  "Cette tâche ne demande pas de contrôle.",
  "Une tâche terminée ou annulée ne se contrôle plus.",
  "Contrôle à quatre yeux : le responsable de la tâche ne la contrôle pas lui-même.",
  "Vous ne pouvez pas contrôler cette tâche.",
  "Répondez à chaque point de la liste de contrôle.",
  "Un point obligatoire n'est pas conforme : le contrôle ne peut pas être validé.",
  "Dites ce qui est à corriger.",
  "Seul le responsable du mandat, s'il ne fait pas la tâche, ou la direction change le contrôle requis.",
  "Indiquez la cause de chaque point non conforme.",
  "Indiquez la cause de l'anomalie.",
  "Une anomalie majeure demande « À corriger ».",
  "Vous ne pouvez pas traiter cette anomalie.",
  "Cette anomalie est déjà traitée.",
] as const;

export function messageQualite(erreur: unknown): string | null {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  return MESSAGES_BASE.find((m) => texte.includes(m)) ?? null;
}

// --- Page Qualité (étape 5.1) ------------------------------------------------------------

const schemaFiltresQualite = z.object({
  type: z.enum(TYPES_PERIODE).catch("annee"),
  p: z.preprocess(vide, z.string().max(10).optional()).catch(undefined),
  prestation: z.preprocess(vide, z.uuid().optional()).catch(undefined),
  controleur: z.preprocess(vide, z.uuid().optional()).catch(undefined),
});

export type FiltresQualite = {
  periode: Periode;
  prestation?: string;
  controleur?: string;
};

/** Par défaut : l'année en cours ; même lecture des périodes que le Cockpit. */
export function lireFiltresQualite(
  recherche: URLSearchParams | Record<string, string | string[] | undefined>,
  aujourdhui: Date,
): FiltresQualite {
  const brut =
    recherche instanceof URLSearchParams
      ? Object.fromEntries(recherche)
      : Object.fromEntries(
          Object.entries(recherche).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  const f = schemaFiltresQualite.parse(brut);
  const { periode: p } = lireFiltresCockpit(
    { type: f.type, ...(f.p ? { p: f.p } : {}) },
    aujourdhui,
  );
  return {
    periode: p,
    ...(f.prestation ? { prestation: f.prestation } : {}),
    ...(f.controleur ? { controleur: f.controleur } : {}),
  };
}

export function parametresQualite(
  f: FiltresQualite,
  remplacer: Partial<Record<"type" | "p" | "prestation" | "controleur", string>> = {},
): Record<string, string> {
  const v: Record<string, string | undefined> = {
    type: f.periode.type,
    p: f.periode.code,
    prestation: f.prestation,
    controleur: f.controleur,
    ...remplacer,
  };
  return Object.fromEntries(
    Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

/** Les mois (« 2026-03 ») couverts par une période, dans l'ordre. */
export function moisDe(p: Periode): string[] {
  const mois: string[] = [];
  const d = new Date(Date.UTC(p.du.getUTCFullYear(), p.du.getUTCMonth(), 1));
  while (d <= p.au) {
    mois.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return mois;
}

export type LigneParCause = {
  cause: string;
  parMois: Record<string, number>;
  total: number;
  majeures: number;
  ouvertes: number;
};

/**
 * Anomalies par cause et par mois (plan § 6) : des causes, jamais des
 * personnes (principe 3). Triées par total décroissant, puis par libellé.
 */
export function compterParCause(
  anomalies: readonly {
    cause: string;
    createdAt: Date;
    gravite: GraviteAnomalie;
    statut: StatutAnomalie;
  }[],
  mois: readonly string[],
): LigneParCause[] {
  const lignes = new Map<string, LigneParCause>();
  for (const a of anomalies) {
    const cle = a.createdAt.toISOString().slice(0, 7);
    if (!mois.includes(cle)) continue;
    const l = lignes.get(a.cause) ?? {
      cause: a.cause,
      parMois: Object.fromEntries(mois.map((m) => [m, 0])),
      total: 0,
      majeures: 0,
      ouvertes: 0,
    };
    l.parMois[cle] = (l.parMois[cle] ?? 0) + 1;
    l.total += 1;
    if (a.gravite === "majeure") l.majeures += 1;
    if (a.statut === "ouverte") l.ouvertes += 1;
    lignes.set(a.cause, l);
  }
  return [...lignes.values()].sort(
    (a, b) => b.total - a.total || a.cause.localeCompare(b.cause, "fr"),
  );
}

/** Jours entiers écoulés depuis une date (attente d'un contrôle). */
export function joursDepuis(date: Date, maintenant: Date): number {
  return Math.max(0, Math.floor((maintenant.getTime() - date.getTime()) / 86_400_000));
}
