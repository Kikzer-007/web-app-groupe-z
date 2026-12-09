import { z } from "zod";
import { TYPES_EVENEMENT, validerDonnees } from "./evenements";

/**
 * Corps de `POST /api/integration/evenements` (phase 3, étape 2) : un
 * événement ou une liste (100 au plus) envoyés par Windmill depuis un système
 * maître. Le client est désigné par son numéro groupe ou par un identifiant
 * externe connu de la fiche. Fonctions pures, testées unitairement.
 */

const SOURCES_SYNCHRONISEES = ["abacus", "brokinsoft", "odoo", "zammad"] as const;

const client = z.union([
  z.object({
    numeroGroupe: z
      .string()
      .trim()
      .regex(/^Z-\d{6}$/, "Numéro groupe attendu (Z-000000)"),
  }),
  z.object({
    systeme: z.enum(SOURCES_SYNCHRONISEES),
    identifiant: z.string().trim().min(1).max(80),
  }),
]);

export const schemaEvenementApi = z.object({
  type: z.enum(TYPES_EVENEMENT),
  client,
  source: z.enum(SOURCES_SYNCHRONISEES),
  cleExterne: z.string().trim().min(1).max(200),
  donnees: z.record(z.string(), z.unknown()).default({}),
  /** Date ISO (AAAA-MM-JJ ou horodatage) ; absente : maintenant. */
  survenuLe: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.date().optional(),
  ),
});

export type EvenementApi = z.output<typeof schemaEvenementApi>;

export const schemaCorpsEvenements = z.array(schemaEvenementApi).min(1).max(100);

export type ResultatLecture =
  | { ok: true; evenements: EvenementApi[] }
  | { ok: false; erreur: string; details?: Record<string, string> };

function erreursParChemin(issues: z.core.$ZodIssue[]): Record<string, string> {
  const erreurs: Record<string, string> = {};
  for (const issue of issues) {
    const chemin = issue.path.map(String).join(".") || "_";
    erreurs[chemin] ??= issue.message;
  }
  return erreurs;
}

/** Lit et valide le corps : structure, puis données de chaque événement selon son type. */
export function lireCorpsEvenements(corps: unknown): ResultatLecture {
  const liste = Array.isArray(corps) ? corps : [corps];
  const lu = schemaCorpsEvenements.safeParse(liste);
  if (!lu.success) {
    const details = erreursParChemin(lu.error.issues);
    // Corps à un seul événement : chemins sans l'indice, plus lisibles pour l'appelant.
    const sansIndice = Array.isArray(corps)
      ? details
      : Object.fromEntries(Object.entries(details).map(([c, m]) => [c.replace(/^0\./, ""), m]));
    return { ok: false, erreur: "corps_invalide", details: sansIndice };
  }
  const details: Record<string, string> = {};
  const evenements: EvenementApi[] = [];
  lu.data.forEach((e, i) => {
    const validation = validerDonnees(e.type, e.donnees);
    if (!validation.ok) {
      for (const [champ, message] of Object.entries(validation.erreurs)) {
        details[`${i}.donnees.${champ}`] = message;
      }
      return;
    }
    evenements.push({ ...e, donnees: validation.donnees });
  });
  if (Object.keys(details).length > 0) {
    return { ok: false, erreur: "donnees_invalides", details };
  }
  const cles = new Set<string>();
  for (const e of evenements) {
    const cle = `${e.source}:${e.cleExterne}`;
    if (cles.has(cle)) {
      return { ok: false, erreur: "cle_externe_dupliquee", details: { cleExterne: e.cleExterne } };
    }
    cles.add(cle);
  }
  return { ok: true, evenements };
}
