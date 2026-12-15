import type { ClientType, EntiteCode, FormeJuridique } from "@/generated/prisma/enums";

/**
 * Pondérations du potentiel groupe (phase 3, étape 7). Un fichier de
 * paramètres, pas de code : chaque service du catalogue reçoit une pertinence
 * de 0 (sans objet) à 1 (attendu) selon le type de client et, pour une
 * société, sa forme juridique. Le score ne compte que les services dont la
 * pertinence atteint `PERTINENCE_MINIMALE`.
 */

export type Pertinence = 0 | 0.25 | 0.5 | 1;

/** Au-dessous, un service n'entre ni dans le dénominateur ni dans les manquants. */
export const PERTINENCE_MINIMALE: Pertinence = 0.5;

/** Niveau de potentiel selon le nombre de services pertinents manquants. */
export const SEUILS_NIVEAU = { eleve: 4, moyen: 1 } as const;

export type ClePonderation = `${EntiteCode}:${string}`;

type Table = Readonly<Partial<Record<ClePonderation, Pertinence>>>;

/** Société : pertinence de base, affinée par forme juridique ci-dessous. */
const SOCIETE: Table = {
  "courtage:assurances_choses": 1,
  "courtage:assurances_personnes": 1,
  "courtage:prevoyance_lpp": 1,
  "courtage:hypotheques": 0.25,
  "fiduciaire:comptabilite": 1,
  "fiduciaire:fiscalite": 1,
  "fiduciaire:salaires": 1,
  "fiduciaire:revision": 0.5,
  "fiduciaire:conseil": 0.5,
  "informatique:infogerance": 1,
  "informatique:materiel": 1,
  "informatique:cloud_m365": 1,
  "informatique:securite": 1,
  "informatique:developpement": 0.25,
};

/** Personne physique : assurances, prévoyance, hypothèque, déclaration d'impôt. */
const PERSONNE: Table = {
  "courtage:assurances_choses": 1,
  "courtage:assurances_personnes": 1,
  "courtage:prevoyance_lpp": 0.5,
  "courtage:hypotheques": 1,
  "fiduciaire:comptabilite": 0,
  "fiduciaire:fiscalite": 1,
  "fiduciaire:salaires": 0,
  "fiduciaire:revision": 0,
  "fiduciaire:conseil": 0.5,
  "informatique:infogerance": 0,
  "informatique:materiel": 0.25,
  "informatique:cloud_m365": 0,
  "informatique:securite": 0,
  "informatique:developpement": 0,
};

/** Ajustements par forme juridique (écrasent la table société). */
const PAR_FORME: Readonly<Partial<Record<FormeJuridique, Partial<Table>>>> = {
  entreprise_individuelle: {
    "courtage:prevoyance_lpp": 0.5,
    "fiduciaire:salaires": 0.5,
    "fiduciaire:revision": 0,
    "informatique:infogerance": 0.5,
    "informatique:securite": 0.5,
  },
  sa: { "fiduciaire:revision": 1 },
  sarl: { "fiduciaire:revision": 0.5 },
  snc: { "fiduciaire:revision": 0 },
  // Formes ajoutées au lot 0 (FMS) : alignées sur la forme la plus proche.
  societe_commandite: { "fiduciaire:revision": 0 },
  societe_commandite_actions: { "fiduciaire:revision": 1 },
  cooperative: { "fiduciaire:revision": 0.5 },
  association: {
    "courtage:prevoyance_lpp": 0.5,
    "fiduciaire:salaires": 0.5,
    "fiduciaire:revision": 0.5,
    "informatique:infogerance": 0.5,
  },
  fondation: { "fiduciaire:revision": 1, "fiduciaire:salaires": 0.5 },
};

export type ProfilClient = { type: ClientType; formeJuridique: FormeJuridique | null };

/** Table de pertinence applicable à un client. */
export function ponderations(profil: ProfilClient): Table {
  if (profil.type === "personne") return PERSONNE;
  const ajustements = profil.formeJuridique ? PAR_FORME[profil.formeJuridique] : undefined;
  return ajustements ? { ...SOCIETE, ...ajustements } : SOCIETE;
}
