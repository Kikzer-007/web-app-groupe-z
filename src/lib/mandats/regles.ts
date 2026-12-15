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
