import { z } from "zod";
import { formaterMontant } from "@/lib/format";

/**
 * Saisie de l'écran Référentiels (FMS lot 0, étape 0.6) : équipes,
 * prestations, niveaux de compétence. Fonctions pures, testées dans
 * tests/unit/referentiels.test.ts ; la base garde les mêmes contraintes.
 */

const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;
const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const libelle = z.string().trim().min(2, "Libellé trop court.").max(120, "Libellé trop long.");
const code = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, "Code : minuscules, chiffres et « _ », 2 à 40 caractères.");
const identifiant = z.preprocess(vide, z.uuid().optional());
const case_ = z.preprocess((v) => v === "on" || v === "true", z.boolean());

export const schemaEquipe = z.object({
  id: identifiant,
  entite: z.enum(ENTITES, "Entité inconnue."),
  libelle,
  responsableId: z.preprocess(vide, z.uuid().optional()),
  actif: case_,
});

/** Tarif saisi en CHF (« 140 », « 142.50 », « 142,50 ») vers une chaîne décimale. */
export const tarif = z.preprocess(
  (v) =>
    typeof v === "string"
      ? v
          .trim()
          .replace(",", ".")
          .replace(/['’\s]/g, "")
      : v,
  z
    .string()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, "Tarif en CHF, par exemple 140 ou 142.50.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
);

export const schemaPrestation = z.object({
  id: identifiant,
  code,
  libelle,
  entite: z.enum(ENTITES, "Entité inconnue."),
  unite: z.enum(["heure", "forfait"], "Unité inconnue."),
  tarifHoraireVente: tarif,
  ordre: z.coerce.number().int().min(0).max(9999).default(0),
  actif: case_,
  // Catalogue des prestations (FMS lot 1) : famille, description, périodicité.
  famille: z.preprocess(vide, z.string().trim().max(60, "Famille trop longue.").optional()),
  description: z.preprocess(
    vide,
    z.string().trim().max(1000, "Description trop longue.").optional(),
  ),
  periodicite: z.preprocess(
    vide,
    z
      .enum(["mensuelle", "trimestrielle", "semestrielle", "annuelle"], "Périodicité inconnue.")
      .optional(),
  ),
});

/** Correspondance d'un ancien service vers les prestations cochées (L1-5). */
export const schemaCorrespondance = z.object({
  entite: z.enum(ENTITES, "Entité inconnue."),
  service: code,
  prestationIds: z.array(z.uuid()).max(50),
});

export const schemaNiveau = z.object({
  id: identifiant,
  code,
  libelle,
  rang: z.coerce.number().int("Rang entier.").min(0, "Rang positif.").max(99),
  actif: case_,
});

/** Lit un formulaire (FormData) en objet simple, cases non cochées comprises. */
export function lireFormulaire(formData: FormData): Record<string, string> {
  const valeurs: Record<string, string> = {};
  for (const [cle, valeur] of formData.entries()) {
    if (typeof valeur === "string" && !cle.startsWith("$ACTION")) {
      valeurs[cle] = valeur;
    }
  }
  return valeurs;
}

export const LIBELLES_UNITE = { heure: "À l'heure", forfait: "Au forfait" } as const;

/** Tarif affiché (CHF 1'142.50), ou un tiret sans tarif. */
export function formaterChf(valeur: { toString(): string } | null | undefined): string {
  return valeur === null || valeur === undefined
    ? "—"
    : formaterMontant(Number(valeur.toString()), { devise: true });
}
