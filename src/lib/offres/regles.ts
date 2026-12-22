import { z } from "zod";
import type { StatutOffre, UnitePrestation } from "@/generated/prisma/enums";

/**
 * Offres (FMS lot 5, étape 5.4 ; D8, L5-5) : statuts, actions, saisies zod,
 * budget repris des lignes. Fonctions pures, testées dans tests/unit/offres.test.ts.
 * La base tient le reste : numéro, total, cycle de vie (`app_offre`).
 */

export const STATUTS_OFFRE = [
  "brouillon",
  "envoyee",
  "acceptee",
  "refusee",
  "expiree",
] as const satisfies readonly StatutOffre[];

export const LIBELLES_STATUT_OFFRE: Readonly<Record<StatutOffre, string>> = {
  brouillon: "Brouillon",
  envoyee: "Envoyée",
  acceptee: "Acceptée",
  refusee: "Refusée",
  expiree: "Expirée",
};

export const LIBELLES_UNITE: Readonly<Record<UnitePrestation, string>> = {
  heure: "heure(s)",
  forfait: "forfait",
};

export const ACTIONS_OFFRE = ["envoyer", "brouillon", "accepter", "refuser", "expirer"] as const;
export type ActionOffre = (typeof ACTIONS_OFFRE)[number];

const CIBLE: Readonly<Record<ActionOffre, StatutOffre>> = {
  envoyer: "envoyee",
  brouillon: "brouillon",
  accepter: "acceptee",
  refuser: "refusee",
  expirer: "expiree",
};

const SUIVANTS: Readonly<Record<StatutOffre, readonly StatutOffre[]>> = {
  brouillon: ["envoyee"],
  envoyee: ["acceptee", "refusee", "expiree", "brouillon"],
  expiree: ["acceptee", "refusee", "brouillon"],
  acceptee: [],
  refusee: [],
};

/** Les actions possibles depuis un statut (la base applique les mêmes règles). */
export function actionsOffre(statut: StatutOffre): ActionOffre[] {
  return ACTIONS_OFFRE.filter((a) => SUIVANTS[statut].includes(CIBLE[a]));
}

export function statutApres(action: ActionOffre): StatutOffre {
  return CIBLE[action];
}

/** Envoyée et sans réponse à sa date de relance : à relancer (plan § 7). */
export function offreARelancer(
  o: { statut: StatutOffre; relanceLe: Date | null },
  aujourdhui: Date,
): boolean {
  return o.statut === "envoyee" && o.relanceLe !== null && o.relanceLe <= aujourdhui;
}

export const JOURS_VALIDITE = 30;

export function ajouterJours(d: Date, jours: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + jours);
  return r;
}

/**
 * Budget de la première année repris des lignes (mandat préparé) : par
 * prestation, des minutes et un tarif pour les lignes à l'heure, un montant
 * pour toutes. Les lignes sans prestation n'entrent pas au budget.
 */
export function budgetDepuisLignes(
  lignes: readonly {
    prestationId: string | null;
    quantite: number;
    unite: UnitePrestation;
    prixUnitaire: number;
  }[],
): {
  prestationId: string;
  minutes: number | null;
  montant: number;
  tarifHoraire: number | null;
}[] {
  const parPrestation = new Map<
    string,
    { minutes: number; heures: boolean; montant: number; tarifs: Set<number> }
  >();
  for (const l of lignes) {
    if (!l.prestationId) continue;
    const p = parPrestation.get(l.prestationId) ?? {
      minutes: 0,
      heures: false,
      montant: 0,
      tarifs: new Set<number>(),
    };
    p.montant += Math.round(l.quantite * l.prixUnitaire * 100) / 100;
    if (l.unite === "heure") {
      p.heures = true;
      p.minutes += Math.round(l.quantite * 60);
      p.tarifs.add(l.prixUnitaire);
    }
    parPrestation.set(l.prestationId, p);
  }
  return [...parPrestation].map(([prestationId, p]) => ({
    prestationId,
    minutes: p.heures ? p.minutes : null,
    montant: Math.round(p.montant * 100) / 100,
    // Un tarif unique se reprend ; plusieurs tarifs : le montant seul fait foi.
    tarifHoraire: p.tarifs.size === 1 ? [...p.tarifs][0]! : null,
  }));
}

// --- Saisies -----------------------------------------------------------------------------------

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texte = (max: number, message: string) =>
  z.preprocess(vide, z.string().trim().max(max, message).optional());
const dateJour = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide")
  .transform((v) => new Date(`${v}T00:00:00Z`))
  .refine((d) => !Number.isNaN(d.getTime()), "Date invalide");
/** Nombre saisi à la suisse ou non : « 1'250.50 », « 1250,5 ». */
const nombre = (message: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/['\s]/g, "").replace(",", ".") : v),
    z.coerce.number(message).finite(message),
  );

export const schemaNouvelleOffre = z.object({
  opportuniteId: z.uuid("Choisissez l'opportunité"),
  valableJusqua: z.preprocess(vide, dateJour.optional()),
  introduction: texte(2000, "Introduction : 2 000 caractères au plus"),
  responsableId: z.preprocess(vide, z.uuid().optional()),
});
export type SaisieNouvelleOffre = z.output<typeof schemaNouvelleOffre>;

export const schemaEnteteOffre = z
  .object({
    offreId: z.uuid(),
    dateOffre: dateJour,
    valableJusqua: dateJour,
    introduction: texte(2000, "Introduction : 2 000 caractères au plus"),
    responsableId: z.uuid("Choisissez le responsable"),
  })
  .refine((o) => o.valableJusqua >= o.dateOffre, {
    message: "La validité ne peut précéder la date de l'offre",
    path: ["valableJusqua"],
  });
export type SaisieEnteteOffre = z.output<typeof schemaEnteteOffre>;

export const schemaLigneOffre = z
  .object({
    offreId: z.uuid(),
    ligneId: z.preprocess(vide, z.uuid().optional()),
    prestationId: z.preprocess(vide, z.uuid().optional()),
    libelle: texte(200, "Libellé : 200 caractères au plus"),
    quantite: nombre("Quantité : un nombre").pipe(
      z.number().gt(0, "Quantité : plus de 0").max(100_000, "Quantité trop grande"),
    ),
    unite: z.enum(["heure", "forfait"], "Choisissez l'unité"),
    prixUnitaire: nombre("Prix : un nombre").pipe(
      z.number().min(-1_000_000, "Prix trop bas").max(1_000_000, "Prix trop élevé"),
    ),
    remarque: texte(500, "Remarque : 500 caractères au plus"),
  })
  .refine((l) => l.prestationId || l.libelle, {
    message: "Choisissez une prestation ou indiquez un libellé",
    path: ["libelle"],
  });
export type SaisieLigneOffre = z.output<typeof schemaLigneOffre>;

export const schemaStatutOffre = z
  .object({
    offreId: z.uuid(),
    action: z.enum(ACTIONS_OFFRE),
    motifRefusId: z.preprocess(vide, z.uuid().optional()),
    motifRefus: texte(500, "Précision : 500 caractères au plus"),
    /** Au refus : l'opportunité est perdue (case cochée par défaut). */
    perdreOpportunite: z.preprocess((v) => v === "on" || v === "1", z.boolean()),
  })
  .refine((s) => s.action !== "refuser" || s.motifRefusId, {
    message: "Choisissez le motif du refus",
    path: ["motifRefusId"],
  });
export type SaisieStatutOffre = z.output<typeof schemaStatutOffre>;

export const schemaRelance = z.object({ offreId: z.uuid(), relanceLe: dateJour });
export const schemaOffreSeule = z.object({ offreId: z.uuid() });
export const schemaSuppressionLigne = z.object({ offreId: z.uuid(), ligneId: z.uuid() });

// --- Liste ---------------------------------------------------------------------------------------

export const VUES_OFFRES = ["mes", "toutes"] as const;
export const ETATS_OFFRES = [
  "en_cours",
  "envoyees",
  "a_relancer",
  "acceptees",
  "refusees",
  "expirees",
  "toutes",
] as const;
export type EtatOffres = (typeof ETATS_OFFRES)[number];
export const LIBELLES_ETAT_OFFRES: Readonly<Record<EtatOffres, string>> = {
  en_cours: "En cours",
  envoyees: "Envoyées, sans réponse",
  a_relancer: "À relancer",
  acceptees: "Acceptées",
  refusees: "Refusées",
  expirees: "Expirées",
  toutes: "Toutes",
};

const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;

const schemaFiltres = z.object({
  vue: z.enum(VUES_OFFRES).catch("mes"),
  etat: z.enum(ETATS_OFFRES).catch("en_cours"),
  entite: z.enum(ENTITES).optional().catch(undefined),
  opportunite: z.preprocess(vide, z.uuid().optional()).catch(undefined),
});
export type FiltresOffres = z.infer<typeof schemaFiltres>;

export function lireFiltresOffres(
  recherche: URLSearchParams | Record<string, string | string[] | undefined>,
): FiltresOffres {
  const brut =
    recherche instanceof URLSearchParams
      ? Object.fromEntries(recherche)
      : Object.fromEntries(
          Object.entries(recherche).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  return schemaFiltres.parse(brut);
}

export function parametresOffres(
  f: FiltresOffres,
  remplacer: Partial<Record<keyof FiltresOffres, string>> = {},
): Record<string, string> {
  const v: Record<string, string | undefined> = {
    vue: f.vue,
    etat: f.etat,
    entite: f.entite,
    opportunite: f.opportunite,
    ...remplacer,
  };
  return Object.fromEntries(
    Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

// --- Messages de la base -----------------------------------------------------------------------

const MESSAGES_BASE = [
  "Une offre commence en brouillon.",
  "Cette opportunité est close : plus de nouvelle offre.",
  "Une offre ne change ni d'opportunité ni de numéro.",
  "Une offre envoyée ne se modifie plus : revenez au brouillon.",
  "Passage de statut impossible pour cette offre.",
  "Ajoutez au moins une ligne avant d'envoyer l'offre.",
  "Ouvrez d'abord le client : une offre acceptée porte un client.",
  "Indiquez le motif du refus.",
  "Le responsable doit être un collaborateur actif.",
  "Seule une offre acceptée prépare un mandat.",
  "La validité ne peut précéder la date de l'offre.",
  "Choisissez une prestation de l'entité de l'offre.",
  "Choisissez un motif de perte actif.",
  "Opportunité introuvable.",
] as const;

export function messageOffre(erreur: unknown): string | null {
  const t = erreur instanceof Error ? erreur.message : String(erreur);
  const trouve = MESSAGES_BASE.find((m) => t.includes(m));
  if (trouve) return trouve;
  if (/row-level security/i.test(t)) {
    return "Vous n'avez pas accès à cette offre ou à cette opportunité.";
  }
  return null;
}
