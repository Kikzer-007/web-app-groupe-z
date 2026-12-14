import { z } from "zod";
import type { CategorieAcces, EntiteCode } from "@/generated/prisma/enums";
import { schemaLien } from "@/lib/dossier/regles";

/**
 * Accès en ligne (évolution du 14.12.2026, evolutions/acces-et-coffre.md).
 * La web-app ne garde aucun mot de passe : le site, l'identifiant de
 * connexion et le lien vers la fiche Bitwarden. Règles pures, testées dans
 * tests/unit/acces.test.ts.
 */

export const CATEGORIES_ACCES = [
  "assurance",
  "avs_caisses",
  "impots",
  "banque",
  "logiciel",
  "administration",
  "fournisseur",
  "autre",
] as const satisfies readonly CategorieAcces[];

export const LIBELLES_CATEGORIE_ACCES: Readonly<Record<CategorieAcces, string>> = {
  assurance: "Assurance",
  avs_caisses: "AVS et caisses",
  impots: "Impôts",
  banque: "Banque",
  logiciel: "Logiciel",
  administration: "Administration",
  fournisseur: "Fournisseur",
  autre: "Autre",
};

/** Coffre retenu le 14.12.2026 : Bitwarden (cloud US ou UE). */
export const HOTES_COFFRE: readonly string[] = ["vault.bitwarden.com", "vault.bitwarden.eu"];

/** Lien vers une fiche Bitwarden : https et hôte du coffre uniquement. */
export const schemaLienCoffre = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .trim()
    .max(500, "Lien Bitwarden : 500 caractères au plus")
    .refine((v) => {
      try {
        const url = new URL(v);
        return url.protocol === "https:" && HOTES_COFFRE.includes(url.hostname);
      } catch {
        return false;
      }
    }, "Lien Bitwarden : copiez l'adresse de la fiche (https://vault.bitwarden.com/… ou .eu)")
    .optional(),
);

/**
 * Vrai si un texte libre semble contenir un mot de passe ou un code
 * (« mdp : … », « password = … », « PIN 1234 »). « Mot de passe dans
 * Bitwarden » reste permis. Simple garde-fou : la
 * remarque n'est pas faite pour les secrets.
 */
export function ressembleSecret(texte: string): boolean {
  return (
    /(mot\s*de\s*passe|mdp|pass\s*word|passwort|pwd)\s*[:=]\s*\S{3,}/i.test(texte) ||
    /\bpin\s*[:=]?\s*\d{4,}/i.test(texte)
  );
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const schemaAcces = z.object({
  /** Absent : nouvel accès ; présent : modification. */
  id: z.preprocess(vide, z.uuid().optional()),
  /** Absent : accès du groupe. */
  clientId: z.preprocess(vide, z.uuid().optional()),
  entite: z.preprocess(vide, z.enum(["courtage", "fiduciaire", "informatique"]).optional()),
  categorie: z.enum(CATEGORIES_ACCES, { message: "Choisissez une catégorie" }),
  libelle: z
    .string()
    .trim()
    .min(2, "Libellé : 2 caractères au moins")
    .max(120, "Libellé : 120 caractères au plus"),
  identifiant: z.preprocess(
    vide,
    z.string().trim().max(200, "Identifiant : 200 caractères au plus").optional(),
  ),
  urlSite: schemaLien,
  urlCoffre: schemaLienCoffre,
  affiliationId: z.preprocess(vide, z.uuid().optional()),
  remarque: z.preprocess(
    vide,
    z
      .string()
      .trim()
      .max(500, "Remarque : 500 caractères au plus")
      .refine(
        (v) => !ressembleSecret(v),
        "Pas de mot de passe ni de code ici : mettez-les dans Bitwarden",
      )
      .optional(),
  ),
});
export type SaisieAcces = z.output<typeof schemaAcces>;

export const schemaSuppressionAcces = z.object({
  id: z.uuid(),
  clientId: z.preprocess(vide, z.uuid().optional()),
});

/**
 * Entités où un collaborateur peut gérer les accès d'un client : toutes les
 * siennes avec `acces.gerer`, sinon celles où il est conseiller principal
 * (responsable du mandat). La base applique la même règle (RLS).
 */
export function entitesGerables(
  acteur: { entites: readonly EntiteCode[]; permissions: readonly string[] },
  principalDans: readonly EntiteCode[],
): EntiteCode[] {
  if (acteur.permissions.includes("acces.gerer")) {
    return [...acteur.entites];
  }
  return acteur.entites.filter((e) => principalDans.includes(e));
}
