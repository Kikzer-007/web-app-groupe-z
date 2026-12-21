import { z } from "zod";

/**
 * Capacité et occupation (FMS lot 4, étape 4.0 ; plan § 3 et § 5.2).
 * Règles pures : les sommes viennent de `app_capacite` (en base).
 */

const JOUR_MS = 86_400_000;

/** Une semaine d'une personne, en minutes (une ligne de `app_capacite`). */
export type SemaineCapacite = {
  utilisateurId: string;
  /** Lundi de la semaine (UTC). */
  semaine: Date;
  capacite: number;
  feries: number;
  absences: number;
  clientsValides: number;
  clientsAutres: number;
  interneValides: number;
  interneAutres: number;
  prevues: number;
  tachesSansPrevision: number;
};

export type SommesCapacite = Omit<SemaineCapacite, "utilisateurId" | "semaine">;

const ZERO: SommesCapacite = {
  capacite: 0,
  feries: 0,
  absences: 0,
  clientsValides: 0,
  clientsAutres: 0,
  interneValides: 0,
  interneAutres: 0,
  prevues: 0,
  tachesSansPrevision: 0,
};

export function sommer(semaines: readonly SommesCapacite[]): SommesCapacite {
  return semaines.reduce<SommesCapacite>(
    (t, s) => ({
      capacite: t.capacite + s.capacite,
      feries: t.feries + s.feries,
      absences: t.absences + s.absences,
      clientsValides: t.clientsValides + s.clientsValides,
      clientsAutres: t.clientsAutres + s.clientsAutres,
      interneValides: t.interneValides + s.interneValides,
      interneAutres: t.interneAutres + s.interneAutres,
      prevues: t.prevues + s.prevues,
      tachesSansPrevision: t.tachesSansPrevision + s.tachesSansPrevision,
    }),
    ZERO,
  );
}

/** Seuils de charge et cible (L4-2, L4-5), en fraction. */
export type SeuilsCharge = { surcharge: number; sousOccupation: number; cibleProductif: number };
export const SEUILS_CHARGE: SeuilsCharge = {
  surcharge: 1.1,
  sousOccupation: 0.6,
  cibleProductif: 0.75,
};

export type Taux = {
  /** Heures saisies (clients et interne) ÷ capacité. */
  occupation: number | null;
  /** Heures sur des mandats clients ÷ capacité. */
  productif: number | null;
  /** Charge prévue ÷ capacité. */
  charge: number | null;
};

/**
 * Taux d'une période (§ 3.5). `valideesSeules` : période close, seules les
 * heures validées comptent ; sinon soumises et brouillons s'y ajoutent.
 */
export function taux(s: SommesCapacite, options: { valideesSeules: boolean }): Taux {
  const part = (m: number) => (s.capacite > 0 ? m / s.capacite : null);
  const clients = s.clientsValides + (options.valideesSeules ? 0 : s.clientsAutres);
  const interne = s.interneValides + (options.valideesSeules ? 0 : s.interneAutres);
  return {
    occupation: part(clients + interne),
    productif: part(clients),
    charge: part(s.prevues),
  };
}

export type EtatCharge = "surcharge" | "sous_occupation" | null;

/** Surcharge : charge prévue d'une semaine au-delà du seuil (L4-5). */
export function enSurcharge(s: SommesCapacite, seuils: SeuilsCharge = SEUILS_CHARGE): boolean {
  return s.capacite > 0 && s.prevues / s.capacite > seuils.surcharge;
}

/** Sous-occupation : taux d'occupation d'un mois clos sous le seuil (L4-5). */
export function enSousOccupation(s: SommesCapacite, seuils: SeuilsCharge = SEUILS_CHARGE): boolean {
  const t = taux(s, { valideesSeules: true }).occupation;
  return t !== null && t < seuils.sousOccupation;
}

/** Lundi (UTC) de la semaine d'une date. */
export function lundiDe(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const decalage = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - decalage * JOUR_MS);
}

/** Semaine en cours : du lundi au dimanche. */
export function bornesSemaine(date: Date): { du: Date; au: Date } {
  const du = lundiDe(date);
  return { du, au: new Date(du.getTime() + 6 * JOUR_MS) };
}

/** Mois civil d'une date. */
export function bornesMois(date: Date): { du: Date; au: Date } {
  return {
    du: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)),
    au: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)),
  };
}

export function ajouterJours(date: Date, jours: number): Date {
  return new Date(date.getTime() + jours * JOUR_MS);
}

/** Pour cent lisible : « 82 % », « — » sans capacité. */
export function pourcentCourt(part: number | null): string {
  return part === null ? "—" : `${Math.round(part * 100)} %`;
}

// ---------------------------------------------------------------------------
// Jours fériés (§ 5.1 ; L4-1 : Vaud pour les trois entités).

/** Dimanche de Pâques (calendrier grégorien, algorithme de Meeus). */
export function paques(annee: number): Date {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(annee, mois - 1, jour));
}

export type JourFerieModele = { date: Date; libelle: string; canton: string | null };

/**
 * Jours fériés officiels du canton de Vaud. Le 1er août est le seul jour
 * fédéral (sans canton) ; les autres sont vaudois.
 */
export function joursFeriesVaud(annee: number): JourFerieModele[] {
  const p = paques(annee);
  const jour = (m: number, j: number) => new Date(Date.UTC(annee, m - 1, j));
  // Lundi du Jeûne fédéral : le lendemain du troisième dimanche de septembre.
  const premierSeptembre = jour(9, 1);
  const premierDimanche = ajouterJours(premierSeptembre, (7 - premierSeptembre.getUTCDay()) % 7);
  const jeune = ajouterJours(premierDimanche, 15);
  return [
    { date: jour(1, 1), libelle: "Nouvel An", canton: "VD" },
    { date: jour(1, 2), libelle: "Saint-Berchtold", canton: "VD" },
    { date: ajouterJours(p, -2), libelle: "Vendredi saint", canton: "VD" },
    { date: ajouterJours(p, 1), libelle: "Lundi de Pâques", canton: "VD" },
    { date: ajouterJours(p, 39), libelle: "Ascension", canton: "VD" },
    { date: ajouterJours(p, 50), libelle: "Lundi de Pentecôte", canton: "VD" },
    { date: jour(8, 1), libelle: "Fête nationale", canton: null },
    { date: jeune, libelle: "Lundi du Jeûne fédéral", canton: "VD" },
    { date: jour(12, 25), libelle: "Noël", canton: "VD" },
  ];
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const schemaJourFerie = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue (AAAA-MM-JJ).")
    .transform((v) => new Date(`${v}T00:00:00Z`))
    .refine((d) => !Number.isNaN(d.getTime()), "Date invalide."),
  libelle: z.string().trim().min(1, "Le libellé est obligatoire.").max(120),
  canton: z.preprocess(
    vide,
    z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
  ),
});

export function lireAnneeFeries(valeur: unknown, defaut: number): number {
  const n = Number(Array.isArray(valeur) ? valeur[0] : valeur);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : defaut;
}

// ---------------------------------------------------------------------------
// Grille de capacité (étape 4.1 ; plan § 6) : personnes × semaines.

export const SEMAINES_GRILLE = 12;
export const SEMAINES_PASSEES = 4;

export type FiltresGrille = {
  /** Lundi de la première semaine affichée. */
  debut: Date;
  equipe?: string;
  entite?: "courtage" | "fiduciaire" | "informatique";
};

const schemaFiltresGrille = z.object({
  debut: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  equipe: z.preprocess(vide, z.string().min(1).max(64).optional()).catch(undefined),
  entite: z
    .preprocess(vide, z.enum(["courtage", "fiduciaire", "informatique"]).optional())
    .catch(undefined),
});

/** Par défaut : 4 semaines passées et 8 à venir (§ 6). */
export function lireFiltresGrille(
  recherche: Record<string, string | string[] | undefined>,
  aujourdhui: Date,
): FiltresGrille {
  const premiere = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const lu = schemaFiltresGrille.parse({
    debut: premiere(recherche["debut"]),
    equipe: premiere(recherche["equipe"]),
    entite: premiere(recherche["entite"]),
  });
  const debut = lu.debut
    ? lundiDe(new Date(`${lu.debut}T00:00:00Z`))
    : ajouterJours(lundiDe(aujourdhui), -7 * SEMAINES_PASSEES);
  return {
    debut: Number.isNaN(debut.getTime()) ? ajouterJours(lundiDe(aujourdhui), -28) : debut,
    ...(lu.equipe ? { equipe: lu.equipe } : {}),
    ...(lu.entite ? { entite: lu.entite } : {}),
  };
}

export function semainesGrille(debut: Date): Date[] {
  return Array.from({ length: SEMAINES_GRILLE }, (_, i) => ajouterJours(debut, 7 * i));
}

export type CelluleGrille = {
  /** Passée : occupation réelle ; en cours ou à venir : charge prévue. */
  nature: "realise" | "prevu";
  part: number | null;
  /** Semaine d'un mois clos : seules les heures validées comptent. */
  valideesSeules: boolean;
  surcharge: boolean;
};

/**
 * Ce que montre une case de la grille. La semaine en cours est « prévue »
 * (la charge des jours restants compte encore) ; une semaine passée montre
 * l'occupation, avec les seules heures validées si elle finit avant le mois
 * en cours (§ 3.5).
 */
export function celluleGrille(
  s: SommesCapacite,
  semaine: Date,
  aujourdhui: Date,
  seuils: SeuilsCharge = SEUILS_CHARGE,
): CelluleGrille {
  const lundiCourant = lundiDe(aujourdhui);
  if (semaine < lundiCourant) {
    const valideesSeules = ajouterJours(semaine, 6) < bornesMois(aujourdhui).du;
    return {
      nature: "realise",
      part: taux(s, { valideesSeules }).occupation,
      valideesSeules,
      surcharge: false,
    };
  }
  return {
    nature: "prevu",
    part: taux(s, { valideesSeules: false }).charge,
    valideesSeules: false,
    surcharge: enSurcharge(s, seuils),
  };
}

/** Mois clos précédent (sous-occupation, L4-5). */
export function moisPrecedent(aujourdhui: Date): { du: Date; au: Date } {
  const debut = bornesMois(aujourdhui).du;
  return bornesMois(ajouterJours(debut, -1));
}

export const schemaSeuilsCharge = z
  .object({
    surcharge: z.coerce.number().int().min(1).max(500),
    sousOccupation: z.coerce.number().int().min(1).max(500),
    cibleProductif: z.coerce.number().int().min(1).max(500),
  })
  .refine((s) => s.sousOccupation < s.surcharge, {
    message: "La sous-occupation doit rester sous la surcharge.",
    path: ["sousOccupation"],
  });

/** Heures décimales pour les exports (deux décimales). */
export function heuresDecimales(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}
