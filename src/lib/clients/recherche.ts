import { z } from "zod";
import { normaliserIde } from "./ide";
import { normaliserEmail, normaliserTexte } from "./normaliser";

/**
 * Paramètres de la liste des clients, lus dans l'URL (filtres partageables).
 * Fonctions pures, testées dans tests/unit/recherche.test.ts.
 */

export const TRIS = ["nom", "numero", "recent"] as const;
export type Tri = (typeof TRIS)[number];
export const LIBELLES_TRI: Readonly<Record<Tri, string>> = {
  nom: "Nom",
  numero: "N° groupe",
  recent: "Plus récents",
};

export const PAR_PAGE = 25;

export const schemaParametresListe = z.object({
  q: z.string().trim().max(120).default(""),
  entite: z.enum(["courtage", "fiduciaire", "informatique"]).optional().catch(undefined),
  conseiller: z.string().trim().max(64).optional().catch(undefined),
  statut: z.enum(["prospect", "actif", "inactif", "efface"]).optional().catch(undefined),
  /** « eleve » : seulement les clients au potentiel groupe élevé (calcul src/lib/potentiel). */
  potentiel: z.enum(["eleve"]).optional().catch(undefined),
  tri: z.enum(TRIS).default("nom").catch("nom"),
  page: z.coerce.number().int().min(1).max(10_000).default(1).catch(1),
});
export type ParametresListe = z.infer<typeof schemaParametresListe>;

/** Lit les paramètres d'URL (valeurs simples ; une valeur répétée garde la première). */
export function lireParametresListe(
  brut: Record<string, string | string[] | undefined>,
): ParametresListe {
  const simples = Object.fromEntries(
    Object.entries(brut).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  return schemaParametresListe.parse(simples);
}

export type Critere =
  | { type: "vide" }
  | { type: "numero"; valeur: string }
  | { type: "ide"; valeur: string }
  | { type: "email"; valeur: string }
  | { type: "texte"; valeur: string };

/**
 * Interprète la saisie unique : n° groupe (Z-123 ou 123), IDE (CHE-…),
 * e-mail (contient @), sinon texte libre normalisé (nom, raison sociale,
 * localité) tolérant aux accents et aux fautes côté SQL (pg_trgm).
 */
export function interpreterRecherche(saisie: string): Critere {
  const s = saisie.trim();
  if (s === "") {
    return { type: "vide" };
  }
  const numero = /^z?-?\s*(\d{1,6})$/i.exec(s);
  if (numero?.[1]) {
    return { type: "numero", valeur: `Z-${numero[1].padStart(6, "0")}` };
  }
  if (/^(che)?[-\s.]*\d[\d\s.-]{7,}\d$/i.test(s)) {
    const ide = normaliserIde(s);
    if (ide) {
      return { type: "ide", valeur: ide };
    }
  }
  if (s.includes("@")) {
    return { type: "email", valeur: normaliserEmail(s) };
  }
  return { type: "texte", valeur: normaliserTexte(s) };
}

/** Reconstruit l'URL de la liste pour un changement de paramètre (pagination, tri). */
export function urlListe(params: ParametresListe, changements: Partial<ParametresListe>): string {
  const fusion = { ...params, ...changements };
  const sp = new URLSearchParams();
  if (fusion.q) sp.set("q", fusion.q);
  if (fusion.entite) sp.set("entite", fusion.entite);
  if (fusion.conseiller) sp.set("conseiller", fusion.conseiller);
  if (fusion.statut) sp.set("statut", fusion.statut);
  if (fusion.potentiel) sp.set("potentiel", fusion.potentiel);
  if (fusion.tri !== "nom") sp.set("tri", fusion.tri);
  if (fusion.page > 1) sp.set("page", String(fusion.page));
  const chaine = sp.toString();
  return chaine ? `/clients?${chaine}` : "/clients";
}
