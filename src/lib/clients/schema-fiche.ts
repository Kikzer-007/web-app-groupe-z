import { z } from "zod";

/**
 * Saisies de la fiche client (liens entre clients, identifiants externes).
 * Schémas zod partagés, validés côté serveur. Testés dans tests/unit/fiche.test.ts.
 */

export const TYPES_LIEN = [
  "dirigeant",
  "associe",
  "conjoint",
  "parent",
  "enfant",
  "societe_mere",
  "filiale",
  "representant",
  "autre",
] as const;

export const SYSTEMES_EXTERNES = ["brokinsoft", "abacus", "odoo", "zammad"] as const;

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const schemaLien = z.object({
  clientId: z.uuid(),
  /** Numéro groupe de l'autre client (Z-000123 ou 123). */
  cible: z
    .string()
    .trim()
    .regex(/^(z-?)?\d{1,6}$/i, "Indiquez le numéro groupe de l'autre client (ex. Z-000123)")
    .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`),
  type: z.enum(TYPES_LIEN),
  libelle: z.preprocess(vide, z.string().trim().max(120).optional()),
});
export type SaisieLien = z.infer<typeof schemaLien>;

export const schemaIdentifiant = z.object({
  clientId: z.uuid(),
  systeme: z.enum(SYSTEMES_EXTERNES),
  identifiant: z
    .string()
    .trim()
    .min(1, "Identifiant obligatoire")
    .max(64)
    .regex(/^[\w.\-/]+$/, "Identifiant : lettres, chiffres, point, tiret et barre oblique"),
  entite: z.preprocess(vide, z.enum(["courtage", "fiduciaire", "informatique"]).optional()),
});
export type SaisieIdentifiant = z.infer<typeof schemaIdentifiant>;

export const schemaSuppression = z.object({ clientId: z.uuid(), id: z.uuid() });

export const ONGLETS = [
  "apercu",
  "courtage",
  "fiduciaire",
  "informatique",
  "historique",
  "taches",
  "demandes",
  "evenements",
  "documents",
  "pieces",
  "acces",
  "consentements",
] as const;
export type Onglet = (typeof ONGLETS)[number];
export const LIBELLES_ONGLET: Readonly<Record<Onglet, string>> = {
  apercu: "Aperçu",
  courtage: "Courtage",
  fiduciaire: "Fiduciaire",
  informatique: "Informatique",
  historique: "Historique",
  taches: "Tâches",
  demandes: "Demandes",
  evenements: "Événements",
  documents: "Documents",
  pieces: "Pièces",
  acces: "Accès",
  consentements: "Consentements",
};
export const schemaOnglet = z.enum(ONGLETS).catch("apercu");

/** Libellé d'un lien vu depuis le client cible (lien inverse). */
export const LIBELLES_LIEN_INVERSE: Readonly<Record<(typeof TYPES_LIEN)[number], string>> = {
  dirigeant: "Dirigé par",
  associe: "Associé",
  conjoint: "Conjoint",
  parent: "Enfant",
  enfant: "Parent",
  societe_mere: "Filiale",
  filiale: "Société mère",
  representant: "Représenté par",
  autre: "Autre",
};
