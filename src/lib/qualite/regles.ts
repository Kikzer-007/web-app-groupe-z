import { z } from "zod";
import type { ReponsePoint, ResultatControle } from "@/generated/prisma/enums";

/**
 * Qualité (FMS lot 5, étape 5.0 ; plan § 5.1, L5-1, L5-2) : listes de
 * contrôle et contrôle à quatre yeux. Les règles qui comptent (qui contrôle,
 * quand une tâche se termine) sont en base ; ici, la saisie et les libellés.
 */

export const LIBELLES_RESULTAT: Readonly<Record<ResultatControle, string>> = {
  valide: "Validé",
  a_corriger: "À corriger",
};

export const LIBELLES_REPONSE: Readonly<Record<ReponsePoint, string>> = {
  conforme: "Conforme",
  non_conforme: "Non conforme",
  sans_objet: "Sans objet",
};
export const REPONSES = ["conforme", "non_conforme", "sans_objet"] as const;

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const coche = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const schemaChecklist = z.object({
  checklistId: z.preprocess(vide, z.uuid().optional()),
  libelle: z
    .string()
    .trim()
    .min(1, "Libellé obligatoire")
    .max(120, "Libellé : 120 caractères au plus"),
  prestationId: z.preprocess(vide, z.uuid().optional()),
  /** Case à cocher : absente, la liste devient inactive (la création envoie « on »). */
  actif: coche,
});
export type SaisieChecklist = z.infer<typeof schemaChecklist>;

export const schemaPoint = z.object({
  checklistId: z.uuid(),
  pointId: z.preprocess(vide, z.uuid().optional()),
  libelle: z.string().trim().min(1, "Point obligatoire").max(300, "Point : 300 caractères au plus"),
  obligatoire: coche,
});
export type SaisiePoint = z.infer<typeof schemaPoint>;

export const schemaRetraitPoint = z.object({ checklistId: z.uuid(), pointId: z.uuid() });

export const schemaControle = z.object({
  tacheId: z.uuid(),
  resultat: z.enum(["valide", "a_corriger"], "Choisissez le résultat du contrôle"),
  commentaire: z.preprocess(
    vide,
    z.string().trim().max(2000, "Commentaire : 2 000 caractères au plus").optional(),
  ),
});

/** Réponses aux points, lues des champs `point-<id>` du formulaire. */
export function lireReponses(champs: Record<string, unknown>): Record<string, ReponsePoint> {
  const reponses: Record<string, ReponsePoint> = {};
  for (const [cle, valeur] of Object.entries(champs)) {
    const id = cle.startsWith("point-") ? cle.slice(6) : null;
    if (id && z.uuid().safeParse(id).success && REPONSES.includes(valeur as ReponsePoint)) {
      reponses[id] = valeur as ReponsePoint;
    }
  }
  return reponses;
}

export const schemaControleRequis = z.object({
  tacheId: z.uuid(),
  controleRequis: coche,
  checklistId: z.preprocess(vide, z.uuid().optional()),
});

/** Où en est le contrôle d'une tâche « contrôle requis ». */
export type EtatControle = "a_demander" | "demande" | "a_corriger" | "valide";

export function etatControle(
  dernier: ResultatControle | null,
  demandeLe: Date | null,
): EtatControle {
  if (dernier === "valide") return "valide";
  if (demandeLe) return "demande";
  return dernier === "a_corriger" ? "a_corriger" : "a_demander";
}

export const LIBELLES_ETAT: Readonly<Record<EtatControle, string>> = {
  a_demander: "Contrôle requis, pas encore demandé",
  demande: "Contrôle demandé",
  a_corriger: "À corriger, puis redemander le contrôle",
  valide: "Contrôle validé",
};

/** Messages des règles de la base, écrits pour l'utilisateur ; les autres restent génériques. */
const MESSAGES_BASE = [
  "Cette tâche demande un contrôle validé avant d'être terminée.",
  "Cette tâche ne demande pas de contrôle.",
  "Une tâche terminée ou annulée ne se contrôle plus.",
  "Contrôle à quatre yeux : le responsable de la tâche ne la contrôle pas lui-même.",
  "Vous ne pouvez pas contrôler cette tâche.",
  "Répondez à chaque point de la liste de contrôle.",
  "Un point obligatoire n'est pas conforme : le contrôle ne peut pas être validé.",
  "Dites ce qui est à corriger.",
  "Seul le responsable du mandat, s'il ne fait pas la tâche, ou la direction change le contrôle requis.",
] as const;

export function messageQualite(erreur: unknown): string | null {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  return MESSAGES_BASE.find((m) => texte.includes(m)) ?? null;
}
