import { z } from "zod";
import type { CanalDemande, StatutDemande } from "@/generated/prisma/enums";
import { dateJour, PRIORITES } from "@/lib/taches/regles";

/**
 * Demandes clients (FMS lot 5, étape 5.2 ; plan § 5.2, L5-4) : ce que le
 * client attend, daté et suivi jusqu'à sa réponse. Le travail qu'une demande
 * déclenche reste une tâche, liée. Fonctions pures ; les droits et la
 * cohérence (entité de la catégorie, mandat, client) sont en base.
 */

export const CANAUX = [
  "email",
  "telephone",
  "guichet",
  "courrier",
  "portail",
] as const satisfies readonly CanalDemande[];
export const LIBELLES_CANAL: Readonly<Record<CanalDemande, string>> = {
  email: "E-mail",
  telephone: "Téléphone",
  guichet: "Guichet",
  courrier: "Courrier",
  portail: "Portail",
};

export const STATUTS_DEMANDE = [
  "nouvelle",
  "en_cours",
  "attente_client",
  "repondue",
  "classee",
] as const satisfies readonly StatutDemande[];
export const LIBELLES_STATUT_DEMANDE: Readonly<Record<StatutDemande, string>> = {
  nouvelle: "Nouvelle",
  en_cours: "En cours",
  attente_client: "En attente du client",
  repondue: "Répondue",
  classee: "Classée sans suite",
};
export const STATUTS_DEMANDE_OUVERTS: readonly StatutDemande[] = [
  "nouvelle",
  "en_cours",
  "attente_client",
];

/** Retard : ni répondue ni classée, échéance passée (plan § 5.2). */
export function demandeEnRetard(
  d: { statut: StatutDemande; echeance: Date },
  aujourdhui: Date,
): boolean {
  return STATUTS_DEMANDE_OUVERTS.includes(d.statut) && d.echeance < aujourdhui;
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const objet = z
  .string()
  .trim()
  .min(1, "Objet obligatoire")
  .max(200, "Objet : 200 caractères au plus");
const texte = (nom: string) =>
  z.preprocess(vide, z.string().trim().max(4000, `${nom} : 4 000 caractères au plus`).optional());

/** Saisie en une ligne : client, catégorie, objet, canal ; le reste est prérempli. */
export const schemaNouvelleDemande = z.object({
  clientId: z.preprocess(vide, z.uuid().optional()),
  /** N° groupe saisi à la main depuis la liste (Z-000123 ou 123). */
  clientNumero: z.preprocess(
    vide,
    z
      .string()
      .trim()
      .regex(/^(z-?)?\d{1,6}$/i, "Indiquez le numéro groupe du client (ex. Z-000123)")
      .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`)
      .optional(),
  ),
  categorieId: z.uuid("Choisissez la catégorie"),
  objet,
  canal: z.enum(CANAUX, "Choisissez le canal"),
  detail: texte("Détail"),
  recueLe: z.preprocess(vide, dateJour.optional()),
  echeance: z.preprocess(vide, dateJour.optional()),
  responsableId: z.preprocess(vide, z.uuid().optional()),
  priorite: z.enum(PRIORITES).default("normale"),
});
export type SaisieNouvelleDemande = z.infer<typeof schemaNouvelleDemande>;

export const schemaModificationDemande = z.object({
  demandeId: z.uuid(),
  categorieId: z.uuid("Choisissez la catégorie"),
  objet,
  detail: texte("Détail"),
  canal: z.enum(CANAUX, "Choisissez le canal"),
  responsableId: z.uuid("Responsable obligatoire"),
  priorite: z.enum(PRIORITES),
  echeance: dateJour,
  statut: z.enum(STATUTS_DEMANDE, "Choisissez le statut"),
  reponse: texte("Réponse"),
});
export type SaisieModificationDemande = z.infer<typeof schemaModificationDemande>;

export const schemaDemandeSeule = z.object({ demandeId: z.uuid() });

export const schemaCategorie = z.object({
  categorieId: z.preprocess(vide, z.uuid().optional()),
  entite: z.enum(["courtage", "fiduciaire", "informatique"], "Choisissez l'entité"),
  libelle: z
    .string()
    .trim()
    .min(1, "Libellé obligatoire")
    .max(120, "Libellé : 120 caractères au plus"),
  delaiJours: z.coerce
    .number("Délai en jours ouvrables")
    .int("Délai en jours entiers")
    .min(0, "Délai : 0 à 120 jours")
    .max(120, "Délai : 0 à 120 jours"),
  ordre: z.coerce.number().int().min(0, "Ordre : 0 à 999").max(999, "Ordre : 0 à 999"),
  actif: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});
export type SaisieCategorie = z.infer<typeof schemaCategorie>;

// --- Liste ---------------------------------------------------------------------------------

export const VUES_DEMANDES = ["mes", "toutes"] as const;
export type VueDemandes = (typeof VUES_DEMANDES)[number];
export const ETATS_LISTE = ["ouvertes", "closes", "toutes"] as const;
export type EtatListe = (typeof ETATS_LISTE)[number];
export const LIBELLES_ETAT_LISTE: Readonly<Record<EtatListe, string>> = {
  ouvertes: "Ouvertes",
  closes: "Répondues ou classées",
  toutes: "Toutes",
};

const schemaFiltres = z.object({
  vue: z.enum(VUES_DEMANDES).catch("mes"),
  etat: z.enum(ETATS_LISTE).catch("ouvertes"),
  categorie: z.preprocess(vide, z.uuid().optional()).catch(undefined),
  retard: z.preprocess((v) => v === "1", z.boolean()).catch(false),
});
export type FiltresDemandes = z.infer<typeof schemaFiltres>;

export function lireFiltresDemandes(
  recherche: URLSearchParams | Record<string, string | string[] | undefined>,
): FiltresDemandes {
  const brut =
    recherche instanceof URLSearchParams
      ? Object.fromEntries(recherche)
      : Object.fromEntries(
          Object.entries(recherche).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  return schemaFiltres.parse(brut);
}

export function parametresDemandes(
  f: FiltresDemandes,
  remplacer: Partial<Record<"vue" | "etat" | "categorie" | "retard", string>> = {},
): Record<string, string> {
  const v: Record<string, string | undefined> = {
    vue: f.vue,
    etat: f.etat,
    categorie: f.categorie,
    retard: f.retard ? "1" : undefined,
    ...remplacer,
  };
  return Object.fromEntries(
    Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

/** Messages des règles de la base, écrits pour l'utilisateur. */
const MESSAGES_BASE = [
  "Le client d'une demande ne change pas.",
  "Choisissez une catégorie active.",
  "Le responsable doit être un collaborateur actif.",
  "La tâche liée doit concerner le même client.",
  "Le mandat rattaché doit être celui du même client et de la même entité.",
] as const;

export function messageDemande(erreur: unknown): string | null {
  const t = erreur instanceof Error ? erreur.message : String(erreur);
  const trouve = MESSAGES_BASE.find((m) => t.includes(m));
  if (trouve) return trouve;
  if (t.includes("demande_client_echeance")) {
    return "L'échéance ne peut pas précéder la réception.";
  }
  if (/row-level security/i.test(t)) {
    return "Vous n'avez pas accès à ce client ou à cette entité.";
  }
  return null;
}
