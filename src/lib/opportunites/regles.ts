import { z } from "zod";
import type { EntiteCode, OpportuniteStatut, OrigineOpportunite } from "@/generated/prisma/enums";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";

/**
 * Opportunités et pipeline (phase 3, étape 4) : statuts, transitions, saisies
 * zod, carte sérialisable pour le tableau. Fonctions pures, testées dans
 * tests/unit/opportunites.test.ts.
 */

export const STATUTS_OPPORTUNITE = [
  "detectee",
  "proposee",
  "offre_en_cours",
  "signee",
  "perdue",
] as const satisfies readonly OpportuniteStatut[];

/** Colonnes du pipeline ; `perdue` est une liste repliée à part. */
export const COLONNES_PIPELINE: readonly OpportuniteStatut[] = [
  "detectee",
  "proposee",
  "offre_en_cours",
  "signee",
];

export const LIBELLES_STATUT_OPPORTUNITE: Readonly<Record<OpportuniteStatut, string>> = {
  detectee: "Détectée",
  proposee: "Proposée",
  offre_en_cours: "Offre en cours",
  signee: "Signée",
  perdue: "Perdue",
};

export const LIBELLES_ORIGINE: Readonly<Record<OrigineOpportunite, string>> = {
  regle: "Règle",
  manuelle: "Manuelle",
  recommandation: "Recommandation",
};

const TRANSITIONS: Readonly<Record<OpportuniteStatut, readonly OpportuniteStatut[]>> = {
  detectee: ["proposee", "perdue"],
  proposee: ["offre_en_cours", "detectee", "perdue"],
  offre_en_cours: ["signee", "proposee", "perdue"],
  signee: [],
  perdue: ["detectee"],
};

export function transitionsDepuis(statut: OpportuniteStatut): readonly OpportuniteStatut[] {
  return TRANSITIONS[statut];
}

export function transitionAutorisee(de: OpportuniteStatut, vers: OpportuniteStatut): boolean {
  return TRANSITIONS[de].includes(vers);
}

/**
 * Transitions d'une carte : l'opportunité d'un prospect ne se signe pas,
 * on ouvre d'abord le client (FMS lot 5, étape 5.3 ; principe 5).
 */
export function transitionsCarte(carte: {
  statut: OpportuniteStatut;
  titulaire: { prospectId: string | null };
}): readonly OpportuniteStatut[] {
  return TRANSITIONS[carte.statut].filter((s) => !(carte.titulaire.prospectId && s === "signee"));
}

export const STATUTS_OUVERTS: readonly OpportuniteStatut[] = [
  "detectee",
  "proposee",
  "offre_en_cours",
];

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;

/** Option « entité:service » du formulaire de création (une seule liste, sans JavaScript). */
export function optionsServices(): { valeur: string; libelle: string; entite: EntiteCode }[] {
  return ENTITES.flatMap((entite) =>
    SERVICES_PAR_ENTITE[entite].map((s) => ({
      valeur: `${entite}:${s.code}`,
      libelle: s.libelle,
      entite,
    })),
  );
}

export function libelleService(entite: EntiteCode, service: string): string {
  return SERVICES_PAR_ENTITE[entite].find((s) => s.code === service)?.libelle ?? service;
}

export const schemaOpportunite = z
  .object({
    clientNumero: z
      .string()
      .trim()
      .regex(/^(z-?)?\d{1,6}$/i, "Indiquez le numéro groupe du client (ex. Z-000123)")
      .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`),
    /** « entite:service », validé contre le catalogue. */
    service: z
      .string()
      .regex(/^(courtage|fiduciaire|informatique):[a-z0-9_]+$/, "Choisissez un service")
      .refine(
        (v) => {
          const [entite, code] = v.split(":") as [EntiteCode, string];
          return SERVICES_PAR_ENTITE[entite].some((s) => s.code === code);
        },
        { message: "Service inconnu" },
      )
      .transform((v) => {
        const [entite, code] = v.split(":") as [EntiteCode, string];
        return { entite, code };
      }),
    titre: z.string().trim().min(3, "Titre : 3 caractères au moins").max(200),
    description: z.preprocess(vide, z.string().trim().max(2000).optional()),
    montantEstime: z.preprocess(
      vide,
      z.coerce.number().finite().min(0).max(1_000_000_000).optional(),
    ),
    echeanceSuivi: z.preprocess(vide, z.coerce.date().optional()),
    responsableId: z.preprocess(vide, z.string().min(1).max(64).optional()),
  })
  .transform(({ service, ...reste }) => ({
    ...reste,
    entite: service.entite,
    service: service.code,
  }));
export type SaisieOpportunite = z.output<typeof schemaOpportunite>;

export const schemaChangementStatut = z
  .object({
    opportuniteId: z.uuid(),
    statut: z.enum(STATUTS_OPPORTUNITE),
    /** Motif du référentiel (étape 5.4), obligatoire pour « perdue ». */
    motifPerteId: z.preprocess(vide, z.uuid().optional()),
    /** Précision libre, facultative. */
    motifPerte: z.preprocess(
      vide,
      z.string().trim().max(500, "Précision : 500 caractères au plus").optional(),
    ),
    ajouterService: z.preprocess((v) => v === "1" || v === "on", z.boolean()),
  })
  .refine((s) => s.statut !== "perdue" || s.motifPerteId, {
    message: "Choisissez le motif de la perte",
    path: ["motifPerteId"],
  });
export type SaisieChangementStatut = z.output<typeof schemaChangementStatut>;

export const schemaFiltres = z.object({
  entite: z.enum(ENTITES).optional().catch(undefined),
  responsable: z.string().max(64).optional().catch(undefined),
  service: z.string().max(40).optional().catch(undefined),
  origine: z.enum(["regle", "manuelle", "recommandation"]).optional().catch(undefined),
});
export type Filtres = z.output<typeof schemaFiltres>;

/** Carte sérialisable (composant client du tableau) : pas de Decimal ni de Date. */
export type CarteOpportunite = {
  id: string;
  titre: string;
  statut: OpportuniteStatut;
  origine: OrigineOpportunite;
  entite: EntiteCode;
  service: string;
  serviceLibelle: string;
  montantEstime: number | null;
  ageJours: number;
  echeanceSuivi: string | null;
  /** Le client, ou le prospect (étape 5.3) : nom, lien, n° de groupe s'il y en a un. */
  titulaire: { nom: string; href: string; numero: string | null; prospectId: string | null };
  responsable: string;
  regle: string | null;
  recommandePar: string | null;
  /** Motif du référentiel, suivi de la précision s'il y en a une. */
  motifPerte: string | null;
  /** Probabilité de l'étape dans l'entité (étape 5.4), en %. */
  probabilite: number;
};

export function ageEnJours(depuis: Date, maintenant: Date): number {
  return Math.max(0, Math.floor((maintenant.getTime() - depuis.getTime()) / 86_400_000));
}

export const schemaRetour = z
  .string()
  .regex(/^\/(?!\/)[\w\-./?=&%]*$/)
  .catch("/pipeline");
