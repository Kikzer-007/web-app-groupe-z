import { z } from "zod";
import type { StatutCollaborateur, TypeAbsence } from "@/generated/prisma/enums";

/**
 * Collaborateurs (FMS lot 0, étape 0.7) : saisie, libellés et calculs purs,
 * testés dans tests/unit/collaborateurs.test.ts. La base garde les mêmes
 * contraintes et décide de la visibilité (RLS).
 */

export const LIBELLES_STATUT: Readonly<Record<StatutCollaborateur, string>> = {
  actif: "Actif",
  absent_longue_duree: "Absent de longue durée",
  sorti: "Sorti",
};

export const LIBELLES_TYPE_ABSENCE: Readonly<Record<TypeAbsence, string>> = {
  vacances: "Vacances",
  formation: "Formation",
  service: "Service (militaire, civil, protection civile)",
  maladie: "Maladie ou accident",
  autre: "Autre",
};

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ")
  .refine((d) => !Number.isNaN(new Date(`${d}T00:00:00Z`).getTime()), "Date invalide");
const dateFacultative = z.preprocess(vide, date.optional());
const decimal = (message: string) =>
  z.preprocess(
    (v) =>
      typeof v === "string"
        ? v
            .trim()
            .replace(",", ".")
            .replace(/['’\s]/g, "")
        : v,
    z.string().regex(/^\d{1,6}(\.\d{1,2})?$/, message),
  );
const pourcent = z.coerce
  .number()
  .int("Nombre entier.")
  .min(1, "1 à 100 %.")
  .max(100, "1 à 100 %.");

export const schemaFiche = z.object({
  utilisateurId: z.uuid(),
  fonction: z.preprocess(vide, z.string().trim().max(120, "Fonction trop longue.").optional()),
  equipeId: z.preprocess(vide, z.uuid().optional()),
  superieurId: z.preprocess(vide, z.uuid().optional()),
  statut: z.enum(["actif", "absent_longue_duree", "sorti"], "Statut inconnu."),
});

export const schemaContrat = z
  .object({
    utilisateurId: z.uuid(),
    dateEntree: date,
    dateSortie: dateFacultative,
    tauxActivite: pourcent,
    heuresHebdo: z.preprocess(
      vide,
      decimal("Heures : un nombre, par exemple 42 ou 41.5.").optional(),
    ),
  })
  .refine((c) => !c.dateSortie || c.dateSortie >= c.dateEntree, {
    message: "La sortie ne peut pas précéder l'entrée.",
    path: ["dateSortie"],
  });

export const schemaAbsence = z
  .object({
    utilisateurId: z.uuid(),
    du: date,
    au: date,
    taux: pourcent.default(100),
    type: z.enum(["vacances", "formation", "service", "maladie", "autre"], "Type inconnu."),
  })
  .refine((a) => a.au >= a.du, { message: "La fin précède le début.", path: ["au"] });

export const schemaCoutHoraire = z
  .object({
    utilisateurId: z.uuid(),
    valeur: decimal("Coût en CHF, par exemple 85 ou 92.50."),
    valableDu: date,
    valableAu: dateFacultative,
    motif: z.string().trim().min(3, "Motif obligatoire (3 caractères au moins).").max(500),
  })
  .refine((c) => !c.valableAu || c.valableAu >= c.valableDu, {
    message: "La fin précède le début.",
    path: ["valableAu"],
  });

export const schemaCompetence = z.object({
  utilisateurId: z.uuid(),
  prestationId: z.uuid(),
  niveauId: z.preprocess(vide, z.uuid().optional()),
});

/** Date du jour (UTC) au format AAAA-MM-JJ. */
export function jourIso(maintenant: Date = new Date()): string {
  return maintenant.toISOString().slice(0, 10);
}

/** Jour décalé de `n` jours (AAAA-MM-JJ). */
export function ajouterJours(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Une date `@db.Date` (minuit UTC) au format AAAA-MM-JJ. */
export function versJour(d: Date): string {
  return d.toISOString().slice(0, 10);
}

type Periode = { du: Date; au: Date; taux: number };

/** Absence en cours un jour donné (la plus forte s'il y en a plusieurs). */
export function absenceDuJour<T extends Periode>(absences: readonly T[], jour: string): T | null {
  const enCours = absences.filter((a) => versJour(a.du) <= jour && versJour(a.au) >= jour);
  return enCours.reduce<T | null>((max, a) => (max && max.taux >= a.taux ? max : a), null);
}

type Contrat = { dateEntree: Date; dateSortie: Date | null };

/** Contrat en vigueur un jour donné : le plus récent commencé et non terminé. */
export function contratEnVigueur<T extends Contrat>(
  contrats: readonly T[],
  jour: string,
): T | null {
  return (
    [...contrats]
      .filter(
        (c) => versJour(c.dateEntree) <= jour && (!c.dateSortie || versJour(c.dateSortie) >= jour),
      )
      .sort((a, b) => b.dateEntree.getTime() - a.dateEntree.getTime())[0] ?? null
  );
}

/** Coût horaire valable un jour donné. */
export function coutValable<T extends { valableDu: Date; valableAu: Date | null }>(
  couts: readonly T[],
  jour: string,
): T | null {
  return (
    [...couts]
      .filter(
        (c) => versJour(c.valableDu) <= jour && (!c.valableAu || versJour(c.valableAu) >= jour),
      )
      .sort((a, b) => b.valableDu.getTime() - a.valableDu.getTime())[0] ?? null
  );
}

/** Texte d'une absence vue par un collègue : « absent » et son taux, jamais le type. */
export function libelleAbsencePublique(taux: number): string {
  return taux >= 100 ? "Absent" : `Absent à ${taux} %`;
}
