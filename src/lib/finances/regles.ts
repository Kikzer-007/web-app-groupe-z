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
