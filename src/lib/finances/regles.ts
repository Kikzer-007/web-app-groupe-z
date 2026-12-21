import { z } from "zod";
import type { EntiteCode } from "@/generated/prisma/enums";

/**
 * Finances internes (FMS lot 3 ; docs/plans/fms-lot-3.md). Règles pures,
 * testables sans base : saisie des budgets, années, filtres.
 */

export const ANNEE_MIN = 2000;
export const ANNEE_MAX = 2100;

/** Année civile du jour (L3-4 : budgets par année civile). */
export function anneeDe(aujourdhui: Date): number {
  return aujourdhui.getUTCFullYear();
}

export const schemaAnnee = z.coerce.number().int().min(ANNEE_MIN).max(ANNEE_MAX);

/** Année lue d'un paramètre d'adresse ; l'année en cours à défaut. */
export function lireAnnee(valeur: unknown, aujourdhui: Date): number {
  const lu = schemaAnnee.safeParse(Array.isArray(valeur) ? valeur[0] : valeur);
  return lu.success ? lu.data : anneeDe(aujourdhui);
}

/**
 * Heures budgétées : « 40 », « 12,5 », « 12.25 », « 12:30 », « 1'200 ».
 * Au quart d'heure, jusqu'à 99 999 heures. Renvoie des minutes, ou null.
 */
export function lireHeures(saisie: string): number | null {
  const v = saisie
    .trim()
    .replace(/['’\s]/g, "")
    .replace(/h$/i, "");
  let minutes: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(v))) {
    minutes = Math.round(Number(`${m[1]}.${m[2] ?? "0"}`) * 60);
  } else if ((m = /^(\d{1,5}):(\d{2})$/.exec(v))) {
    const mm = Number(m[2]);
    minutes = mm < 60 ? Number(m[1]) * 60 + mm : null;
  }
  if (minutes === null || minutes % 15 !== 0) {
    return null;
  }
  return minutes;
}

/** 750 → « 12,5 » ; 0 → « 0 » ; null → « ». */
export function heuresEnTexte(minutes: number | null): string {
  return minutes === null ? "" : String(minutes / 60).replace(".", ",");
}

/**
 * Montant en CHF : « 6000 », « 6'000 », « 6 000.50 », « 6000,50 ». Renvoie
 * une chaîne décimale (pour Prisma Decimal), ou null si illisible.
 */
export function lireMontant(saisie: string, max = 9_999_999_999.99): string | null {
  const v = saisie
    .trim()
    .replace(/['’\s]/g, "")
    .replace(/^CHF/i, "")
    .replace(",", ".");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(v) || Number(v) > max) {
    return null;
  }
  return Number(v).toFixed(2);
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const heures = z.preprocess(
  vide,
  z
    .string()
    .transform((v, ctx) => {
      const minutes = lireHeures(v);
      if (minutes === null) {
        ctx.addIssue({
          code: "custom",
          message: "Heures au quart d'heure, par exemple 40, 12,5 ou 12:30.",
        });
        return z.NEVER;
      }
      return minutes;
    })
    .optional(),
);

const montant = (message: string, positif = false) =>
  z.preprocess(
    vide,
    z
      .string()
      .transform((v, ctx) => {
        const lu = lireMontant(v);
        if (lu === null || (positif && Number(lu) === 0)) {
          ctx.addIssue({ code: "custom", message });
          return z.NEVER;
        }
        return lu;
      })
      .optional(),
  );

/** Une ligne de budget (onglet Finances de la fiche mandat). */
export const schemaLigneBudget = z
  .object({
    id: z.preprocess(vide, z.uuid().optional()),
    mandatId: z.uuid(),
    annee: schemaAnnee,
    /** Vide : la ligne vaut pour tout le mandat. */
    prestationId: z.preprocess(vide, z.uuid().optional()),
    heures,
    montant: montant("Honoraires prévus en CHF, par exemple 6000 ou 6'000.50."),
    tarifHoraire: montant("Tarif horaire en CHF, par exemple 150 ou 162.50.", true),
    remarque: z.preprocess(vide, z.string().trim().max(500).optional()),
  })
  .refine((l) => l.heures !== undefined || l.montant !== undefined, {
    message: "Indiquez des heures, des honoraires prévus, ou les deux.",
    path: ["heures"],
  });
export type LigneBudgetSaisie = z.infer<typeof schemaLigneBudget>;

export const schemaSuppressionBudget = z.object({ id: z.uuid(), mandatId: z.uuid() });

export const schemaCopieBudget = z
  .object({ mandatId: z.uuid(), de: schemaAnnee, vers: schemaAnnee })
  .refine((c) => c.de !== c.vers, { message: "Choisissez deux années différentes." });

/** Total d'un budget : heures (minutes) et montant (CHF). */
export function totalBudget(
  lignes: readonly { minutes: number | null; montant: { toString(): string } | null }[],
): { minutes: number; montant: number } {
  let minutes = 0;
  let centimes = 0;
  for (const l of lignes) {
    minutes += l.minutes ?? 0;
    centimes += Math.round(Number(l.montant?.toString() ?? 0) * 100);
  }
  return { minutes, montant: centimes / 100 };
}

/**
 * Tarif horaire retenu pour une ligne : celui de la ligne, sinon celui de la
 * prestation (§ 5.1) ; null si aucun (heures « sans tarif »).
 */
export function tarifRetenu(
  ligne: { tarifHoraire: { toString(): string } | null },
  prestation: { tarifHoraireVente: { toString(): string } | null } | null,
): number | null {
  const v = ligne.tarifHoraire ?? prestation?.tarifHoraireVente ?? null;
  return v === null ? null : Number(v.toString());
}

// ---------------------------------------------------------------------------
// Liste des budgets (menu Finances internes)

export const schemaFiltresBudgets = z.object({
  annee: schemaAnnee.optional().catch(undefined),
  entite: z.enum(["courtage", "fiduciaire", "informatique"]).optional().catch(undefined),
  responsable: z.uuid().optional().catch(undefined),
});
export type FiltresBudgets = { annee: number; entite?: EntiteCode; responsable?: string };

export function lireFiltresBudgets(
  parametres: URLSearchParams | Record<string, string | string[] | undefined>,
  aujourdhui: Date,
): FiltresBudgets {
  const brut =
    parametres instanceof URLSearchParams
      ? Object.fromEntries(parametres.entries())
      : Object.fromEntries(
          Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  const lu = schemaFiltresBudgets.parse(brut);
  return {
    annee: lu.annee ?? anneeDe(aujourdhui),
    ...(lu.entite ? { entite: lu.entite } : {}),
    ...(lu.responsable ? { responsable: lu.responsable } : {}),
  };
}

// ---------------------------------------------------------------------------
// Honoraires facturés (étape 3.1 ; § 5.3)

export type StatutHonoraire = "facture" | "encaisse" | "annule";

export const LIBELLES_STATUT_HONORAIRE: Readonly<Record<StatutHonoraire, string>> = {
  facture: "Facturé",
  encaisse: "Encaissé",
  annule: "Annulé",
};

/** Montant d'une facture, négatif pour une note de crédit ; jamais zéro. */
export function lireMontantSigne(saisie: string): string | null {
  const v = saisie.trim().replace(/^[−–]/, "-");
  const negatif = v.startsWith("-");
  const lu = lireMontant(negatif ? v.slice(1) : v);
  if (lu === null || Number(lu) === 0) {
    return null;
  }
  return negatif ? `-${lu}` : lu;
}

const dateIso = z
  .string({ error: "Date requise." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ.")
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Date invalide.");
const date = z.preprocess(vide, dateIso);
/** Facultative : un champ vide vaut « pas de date » (le preprocess est dehors). */
const dateFacultative = z.preprocess(vide, dateIso.optional());

export const schemaHonoraire = z
  .object({
    id: z.preprocess(vide, z.uuid().optional()),
    /** Mandat : son identifiant, ou son numéro (« M-000123 ») saisi dans la liste. */
    mandatId: z.preprocess(vide, z.uuid().optional()),
    mandatNumero: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() || undefined : v),
      z
        .string()
        .regex(/^M-\d{6}$/, "Numéro de mandat au format M-000123.")
        .optional(),
    ),
    dateFacture: date,
    periodeDu: dateFacultative,
    periodeAu: dateFacultative,
    montant: z.string({ error: "Montant requis." }).transform((v, ctx) => {
      const lu = lireMontantSigne(v);
      if (lu === null) {
        ctx.addIssue({
          code: "custom",
          message: "Montant hors TVA en CHF, par exemple 1200 ou -150 pour une note de crédit.",
        });
        return z.NEVER;
      }
      return lu;
    }),
    statut: z.enum(["facture", "encaisse", "annule"]).catch("facture"),
    numeroFacture: z.preprocess(vide, z.string().trim().max(60).optional()),
    prestationId: z.preprocess(vide, z.uuid().optional()),
    remarque: z.preprocess(vide, z.string().trim().max(500).optional()),
  })
  .refine((h) => h.id || h.mandatId || h.mandatNumero, {
    message: "Indiquez le numéro du mandat.",
    path: ["mandatNumero"],
  })
  .refine((h) => !h.periodeDu || !h.periodeAu || h.periodeAu >= h.periodeDu, {
    message: "La fin de la période précède son début.",
    path: ["periodeAu"],
  });
export type HonoraireSaisi = z.infer<typeof schemaHonoraire>;

export const schemaStatutHonoraire = z.object({
  id: z.uuid(),
  statut: z.enum(["facture", "encaisse", "annule"]),
});

/** Total facturé (hors annulés), au centime. */
export function totalHonoraires(
  lignes: readonly { montant: { toString(): string }; statut: StatutHonoraire }[],
): number {
  let centimes = 0;
  for (const l of lignes) {
    if (l.statut !== "annule") centimes += Math.round(Number(l.montant.toString()) * 100);
  }
  return centimes / 100;
}

export type FiltresHonoraires = {
  annee: number;
  entite?: EntiteCode;
  statut?: StatutHonoraire;
};

export function lireFiltresHonoraires(
  parametres: URLSearchParams | Record<string, string | string[] | undefined>,
  aujourdhui: Date,
): FiltresHonoraires {
  const brut =
    parametres instanceof URLSearchParams
      ? Object.fromEntries(parametres.entries())
      : Object.fromEntries(
          Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  const base = lireFiltresBudgets(brut, aujourdhui);
  const statut = z
    .enum(["facture", "encaisse", "annule"])
    .optional()
    .catch(undefined)
    .parse(brut["statut"]);
  return {
    annee: base.annee,
    ...(base.entite ? { entite: base.entite } : {}),
    ...(statut ? { statut } : {}),
  };
}

// ---------------------------------------------------------------------------
// Rentabilité (étape 3.3 ; § 5.4). Les sommes viennent de la base
// (app_rentabilite_mandats) ; ici, les rapports et les seuils.

/** Seuils de consommation du budget (L3-5), en fraction ; réglés en base (étape 3.4). */
export type Seuils = { avertissement: number; depassement: number };
export const SEUILS_BUDGET: Seuils = { avertissement: 0.8, depassement: 1 };

export type SommesRentabilite = {
  minutesValidees: number;
  minutesSoumises: number;
  valeurTemps: number;
  minutesSansTarif: number;
  /** null sans rentabilite.consulter (L3-3). */
  coutInterne: number | null;
  minutesSansCout: number | null;
  honoraires: number;
};

export type EtatBudget = "sans_budget" | "ok" | "avertissement" | "depasse";

export type Indicateurs = {
  /** Part du budget consommée, en heures et en francs (valeur du temps) ; null sans budget. */
  consommationHeures: number | null;
  consommationMontant: number | null;
  /** Honoraires − coût interne ; null sans le coût. */
  marge: number | null;
  margePourcent: number | null;
  /** Honoraires facturés ÷ valeur du temps ; null sans valeur. */
  realisation: number | null;
  etat: EtatBudget;
};

const rapport = (a: number, b: number | null | undefined) => (b && b > 0 ? a / b : null);

export function indicateurs(
  s: SommesRentabilite,
  budget: { minutes: number | null; montant: number | null },
  seuils: Seuils = SEUILS_BUDGET,
): Indicateurs {
  const consommationHeures = rapport(s.minutesValidees, budget.minutes);
  const consommationMontant = rapport(s.valeurTemps, budget.montant);
  const marge = s.coutInterne === null ? null : round2(s.honoraires - s.coutInterne);
  const plus = Math.max(consommationHeures ?? -1, consommationMontant ?? -1);
  const etat: EtatBudget =
    consommationHeures === null && consommationMontant === null
      ? "sans_budget"
      : plus >= seuils.depassement
        ? "depasse"
        : plus >= seuils.avertissement
          ? "avertissement"
          : "ok";
  return {
    consommationHeures,
    consommationMontant,
    marge,
    margePourcent: marge === null ? null : rapport(marge, s.honoraires),
    realisation: rapport(s.honoraires, s.valeurTemps),
    etat,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const LIBELLES_ETAT_BUDGET: Readonly<Record<EtatBudget, string>> = {
  sans_budget: "Sans budget",
  ok: "Dans le budget",
  avertissement: "Seuil d'avertissement",
  depasse: "Dépassé",
};

/** Libellé d'un état avec le seuil réglé : « 80 % atteints ». */
export function libelleEtat(etat: EtatBudget, seuils: Seuils = SEUILS_BUDGET): string {
  return etat === "avertissement"
    ? `${Math.round(seuils.avertissement * 100)} % atteints`
    : LIBELLES_ETAT_BUDGET[etat];
}

export type CodeSeuil = "avertissement" | "depassement";

/**
 * Seuils franchis (étape 3.4) : pour chacun, la mesure la plus consommée
 * (heures ou francs) et sa part. Le dépassement implique l'avertissement.
 */
export function seuilsFranchis(
  i: Pick<Indicateurs, "consommationHeures" | "consommationMontant">,
  seuils: Seuils = SEUILS_BUDGET,
): { seuil: CodeSeuil; mesure: "heures" | "montant"; part: number }[] {
  const h = i.consommationHeures ?? -1;
  const m = i.consommationMontant ?? -1;
  const mesure = h >= m ? ("heures" as const) : ("montant" as const);
  const part = Math.max(h, m);
  if (part < 0) return [];
  return (["avertissement", "depassement"] as const)
    .filter((c) => part >= seuils[c])
    .map((seuil) => ({ seuil, mesure, part }));
}

/** Titre de la tâche créée au responsable quand un seuil est franchi. */
export function titreTacheDepassement(
  mandatNumero: string,
  annee: number,
  seuil: CodeSeuil,
  seuils: Seuils = SEUILS_BUDGET,
): string {
  return seuil === "depassement"
    ? `Budget ${annee} dépassé : mandat ${mandatNumero}`
    : `Budget ${annee} à ${Math.round(seuils.avertissement * 100)} % : mandat ${mandatNumero}`;
}

export const schemaSeuils = z
  .object({
    avertissement: z.coerce.number().int().min(1).max(500),
    depassement: z.coerce.number().int().min(1).max(500),
    tacheAvertissement: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
    tacheDepassement: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  })
  .refine((s) => s.avertissement < s.depassement, {
    message: "L'avertissement doit rester sous le dépassement.",
    path: ["avertissement"],
  });

/** « 82 % », ou « — ». */
export function pourcent(v: number | null): string {
  return v === null ? "—" : `${Math.round(v * 100)} %`;
}

export type FiltresRentabilite = {
  annee: number;
  entite?: EntiteCode;
  depassement?: boolean;
};

export function lireFiltresRentabilite(
  parametres: URLSearchParams | Record<string, string | string[] | undefined>,
  aujourdhui: Date,
): FiltresRentabilite {
  const brut =
    parametres instanceof URLSearchParams
      ? Object.fromEntries(parametres.entries())
      : Object.fromEntries(
          Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  const base = lireFiltresBudgets(brut, aujourdhui);
  return {
    annee: base.annee,
    ...(base.entite ? { entite: base.entite } : {}),
    ...(brut["depassement"] === "1" ? { depassement: true } : {}),
  };
}

/** Bornes de l'année civile, en dates SQL. */
export function bornesAnnee(annee: number): { du: string; au: string } {
  return { du: `${annee}-01-01`, au: `${annee}-12-31` };
}
