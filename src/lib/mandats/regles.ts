import { z } from "zod";
import type {
  AssurancesMandat,
  ContrePrestationsTva,
  MethodeTva,
  ModeFacturation,
  Periodicite,
  RealisePar,
  RoleMembreMandat,
  StatutMandat,
} from "@/generated/prisma/enums";

/**
 * Mandats (FMS lot 1, docs/plans/fms-lot-1.md) : libellés et règles pures.
 * Les mêmes règles sont appliquées en base (migration 20261215200000_mandats).
 */

export const LIBELLES_STATUT_MANDAT: Readonly<Record<StatutMandat, string>> = {
  en_preparation: "En préparation",
  actif: "Actif",
  suspendu: "Suspendu",
  en_resiliation: "En résiliation",
  termine: "Terminé",
};

/** Transitions admises (L1-2) ; miroir du trigger `app_mandat_cycle_de_vie`. */
export const TRANSITIONS_MANDAT: Readonly<Record<StatutMandat, readonly StatutMandat[]>> = {
  en_preparation: ["actif", "termine"],
  actif: ["suspendu", "en_resiliation", "termine"],
  suspendu: ["actif", "en_resiliation", "termine"],
  en_resiliation: ["actif", "termine"],
  termine: [],
};

export function transitionAdmise(de: StatutMandat, vers: StatutMandat): boolean {
  return TRANSITIONS_MANDAT[de].includes(vers);
}

/** Statuts qui exigent un motif (suspendre, résilier, terminer). */
export function motifRequis(statut: StatutMandat): boolean {
  return statut === "suspendu" || statut === "en_resiliation" || statut === "termine";
}

/** Un mandat « en cours » occupe le couple client × entité et exige un responsable. */
export function estEnCours(statut: StatutMandat): boolean {
  return statut === "actif" || statut === "suspendu" || statut === "en_resiliation";
}

export const LIBELLES_ROLE_MEMBRE: Readonly<Record<RoleMembreMandat, string>> = {
  responsable: "Responsable",
  gestionnaire: "Gestionnaire",
  collaborateur: "Collaborateur",
  controleur: "Contrôleur",
};

export const LIBELLES_REALISE_PAR: Readonly<Record<RealisePar, string>> = {
  nous: "Nous",
  client: "Le client",
  tiers: "Un tiers",
  non_concerne: "Non concerné",
};

export const LIBELLES_MODE_FACTURATION: Readonly<Record<ModeFacturation, string>> = {
  forfait: "Forfait",
  temps_passe: "Temps passé",
  mixte: "Mixte",
};

export const LIBELLES_PERIODICITE: Readonly<Record<Periodicite, string>> = {
  mensuelle: "Mensuelle",
  trimestrielle: "Trimestrielle",
  semestrielle: "Semestrielle",
  annuelle: "Annuelle",
};

export const LIBELLES_METHODE_TVA: Readonly<Record<MethodeTva, string>> = {
  effective: "Méthode effective",
  tdfn: "Taux de la dette fiscale nette (TDFN)",
  taux_forfaitaire: "Taux forfaitaire",
};

export const LIBELLES_CONTRE_PRESTATIONS: Readonly<Record<ContrePrestationsTva, string>> = {
  convenues: "Contre-prestations convenues",
  recues: "Contre-prestations reçues",
};

export const LIBELLES_ASSURANCES: Readonly<Record<AssurancesMandat, string>> = {
  chez_nous: "Chez nous (courtage du groupe)",
  externe: "Externe",
  inconnu: "Inconnu",
};

/** « Pour ce mandat, nous nous occupons de : … » */
export function nousNousOccuponsDe(
  prestations: readonly { realisePar: RealisePar; libelle: string }[],
): string[] {
  return prestations.filter((p) => p.realisePar === "nous").map((p) => p.libelle);
}

// ---------------------------------------------------------------------------
// Saisie (étape 1.3). La base garde les mêmes règles (trigger, CHECK, RLS).
// ---------------------------------------------------------------------------

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texte = (max: number, message: string) =>
  z.preprocess(vide, z.string().trim().max(max, message).optional());
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ")
  .refine((d) => !Number.isNaN(new Date(`${d}T00:00:00Z`).getTime()), "Date invalide");
const periodicite = z.enum(["mensuelle", "trimestrielle", "semestrielle", "annuelle"], {
  message: "Périodicité inconnue.",
});

export const schemaCreationMandat = z.object({
  clientId: z.uuid("Client inconnu."),
  responsableId: z.uuid("Choisissez le responsable du mandat."),
  prestationIds: z.array(z.uuid()).default([]),
  remarques: texte(2000, "Remarques trop longues."),
});

export const schemaApercuMandat = z
  .object({
    mandatId: z.uuid(),
    modeFacturation: z.preprocess(
      vide,
      z.enum(["forfait", "temps_passe", "mixte"], "Mode de facturation inconnu.").optional(),
    ),
    exerciceMoisDebut: z.coerce
      .number()
      .int()
      .min(1, "Mois de début d'exercice : 1 à 12.")
      .max(12, "Mois de début d'exercice : 1 à 12."),
    frequenceComptable: z.preprocess(vide, periodicite.optional()),
    tvaAssujetti: z.preprocess(
      vide,
      z
        .enum(["oui", "non"])
        .transform((v) => v === "oui")
        .optional(),
    ),
    tvaMethode: z.preprocess(
      vide,
      z.enum(["effective", "tdfn", "taux_forfaitaire"], "Méthode TVA inconnue.").optional(),
    ),
    tvaContrePrestations: z.preprocess(vide, z.enum(["convenues", "recues"]).optional()),
    tvaPeriodicite: z.preprocess(vide, periodicite.optional()),
    logicielClient: texte(120, "Logiciel du client : 120 caractères au plus."),
    logicielTenue: texte(120, "Logiciel de tenue : 120 caractères au plus."),
    logicielsRemarque: texte(500, "Remarque sur les logiciels trop longue."),
    assurances: z.enum(["chez_nous", "externe", "inconnu"], "Assurances : valeur inconnue."),
    remarques: texte(2000, "Remarques trop longues."),
  })
  .refine(
    (s) =>
      s.tvaAssujetti === true || (!s.tvaMethode && !s.tvaContrePrestations && !s.tvaPeriodicite),
    { message: "Le volet TVA ne se remplit que pour un client assujetti." },
  );

export const schemaStatutMandat = z
  .object({
    mandatId: z.uuid(),
    statut: z.enum(
      ["en_preparation", "actif", "suspendu", "en_resiliation", "termine"],
      "Statut inconnu.",
    ),
    motif: texte(500, "Motif trop long."),
    debut: z.preprocess(vide, date.optional()),
    fin: z.preprocess(vide, date.optional()),
  })
  .refine((s) => !motifRequis(s.statut) || (s.motif?.length ?? 0) >= 3, {
    message: "Indiquez le motif (3 caractères au moins).",
  })
  .refine((s) => s.statut !== "actif" || Boolean(s.debut), {
    message: "Indiquez la date de début du mandat.",
  })
  .refine((s) => s.statut !== "termine" || Boolean(s.fin), {
    message: "Indiquez la date de fin du mandat.",
  });

export const schemaPrestationMandat = z.object({
  mandatId: z.uuid(),
  prestationId: z.uuid("Choisissez une prestation."),
  realisePar: z.enum(["nous", "client", "tiers", "non_concerne"], "Valeur inconnue."),
  frequence: z.preprocess(vide, periodicite.optional()),
  remarque: texte(500, "Remarque trop longue."),
});

export const schemaMembreMandat = z.object({
  mandatId: z.uuid(),
  utilisateurId: z.uuid("Choisissez un collaborateur."),
  role: z.enum(["gestionnaire", "collaborateur", "controleur"], "Rôle inconnu."),
});

export const schemaResponsableMandat = z.object({
  mandatId: z.uuid(),
  utilisateurId: z.uuid("Choisissez le nouveau responsable."),
});

export const schemaLigneMandat = z.object({ mandatId: z.uuid(), id: z.uuid() });

/** Date d'un champ `<input type="date">` vers une date UTC à minuit. */
export function versDate(jour: string): Date {
  return new Date(`${jour}T00:00:00Z`);
}

/** Libellé d'une transition, pour le bouton qui la déclenche. */
export const LIBELLES_ACTION_STATUT: Readonly<Record<StatutMandat, string>> = {
  en_preparation: "Remettre en préparation",
  actif: "Activer",
  suspendu: "Suspendre",
  en_resiliation: "Résilier",
  termine: "Terminer",
};

const LIBELLES_COLONNES: Readonly<Record<string, string>> = {
  statut: "statut",
  motif_statut: "motif",
  debut: "début",
  fin: "fin",
  mode_facturation: "facturation",
  exercice_mois_debut: "exercice",
  frequence_comptable: "fréquence comptable",
  tva_assujetti: "assujettissement TVA",
  tva_methode: "méthode TVA",
  tva_contre_prestations: "contre-prestations TVA",
  tva_periodicite: "périodicité TVA",
  logiciel_client: "logiciel du client",
  logiciel_tenue: "logiciel de tenue",
  logiciels_remarque: "remarque logiciels",
  assurances: "assurances",
  remarques: "remarques",
  realise_par: "réalisé par",
  frequence: "fréquence",
  remarque: "remarque",
  role: "rôle",
  utilisateur_id: "personne",
};

/** Colonnes changées entre deux états du journal, en libellés lisibles. */
export function champsModifies(avant: unknown, apres: unknown): string[] {
  if (!avant || !apres || typeof avant !== "object" || typeof apres !== "object") {
    return [];
  }
  const a = avant as Record<string, unknown>;
  const b = apres as Record<string, unknown>;
  return Object.keys(LIBELLES_COLONNES)
    .filter((cle) => cle in b && JSON.stringify(a[cle]) !== JSON.stringify(b[cle]))
    .map((cle) => LIBELLES_COLONNES[cle]!);
}

export const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
] as const;

/** « janvier à décembre », « juillet à juin » */
export function libelleExercice(moisDebut: number): string {
  const debut = MOIS[(moisDebut - 1 + 12) % 12]!;
  const fin = MOIS[(moisDebut - 2 + 12) % 12]!;
  return `${debut} à ${fin}`;
}
