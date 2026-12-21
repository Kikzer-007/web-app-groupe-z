import { z } from "zod";
import type { StatutProspect } from "@/generated/prisma/enums";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";
import { dateJour } from "@/lib/taches/regles";

/**
 * Prospects (FMS lot 5, étape 5.3 ; principe 5, L5-6, L5-7) : qui pourrait
 * devenir client. Pas de numéro de groupe ni de consentement, données
 * minimales ; devient client par le formulaire d'ouverture. Fonctions pures ;
 * les droits et la cohérence sont en base.
 */

export const STATUTS_PROSPECT = [
  "nouveau",
  "en_contact",
  "converti",
  "sans_suite",
] as const satisfies readonly StatutProspect[];

export const LIBELLES_STATUT_PROSPECT: Readonly<Record<StatutProspect, string>> = {
  nouveau: "Nouveau",
  en_contact: "En contact",
  converti: "Converti",
  sans_suite: "Sans suite",
};

export const STATUTS_PROSPECT_OUVERTS: readonly StatutProspect[] = ["nouveau", "en_contact"];

/** Effacement d'un prospect non converti, sans activité (L5-7). */
export const MOIS_CONSERVATION_PROSPECT = 24;

/** Prochaine action dépassée : en tête de liste (plan § 7). */
export function prospectEnRetard(
  p: { statut: StatutProspect; prochaineActionLe: Date | null },
  aujourdhui: Date,
): boolean {
  return (
    STATUTS_PROSPECT_OUVERTS.includes(p.statut) &&
    p.prochaineActionLe !== null &&
    p.prochaineActionLe < aujourdhui
  );
}

/** Date d'effacement automatique d'un prospect non converti. */
export function effacementPrevu(derniereActivite: Date): Date {
  const d = new Date(derniereActivite);
  d.setUTCMonth(d.getUTCMonth() + MOIS_CONSERVATION_PROSPECT);
  return d;
}

export function ancienneteJours(depuis: Date, maintenant: Date): number {
  return Math.max(0, Math.floor((maintenant.getTime() - depuis.getTime()) / 86_400_000));
}

// --- Saisies -----------------------------------------------------------------------------------

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texte = (max: number, message: string) =>
  z.preprocess(vide, z.string().trim().max(max, message).optional());
const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;

export const schemaProspect = z
  .object({
    prospectId: z.preprocess(vide, z.uuid().optional()),
    type: z.enum(["personne", "societe"], "Choisissez personne ou société"),
    prenom: texte(100, "Prénom : 100 caractères au plus"),
    nomFamille: texte(100, "Nom : 100 caractères au plus"),
    raisonSociale: texte(200, "Raison sociale : 200 caractères au plus"),
    contact: texte(200, "Contact : 200 caractères au plus"),
    email: z.preprocess(vide, z.email("Adresse e-mail invalide").max(200).optional()),
    telephone: texte(40, "Téléphone : 40 caractères au plus"),
    localite: texte(100, "Localité : 100 caractères au plus"),
    entite: z.enum(ENTITES, "Choisissez l'entité intéressée"),
    origineId: z.uuid("Choisissez l'origine"),
    recommandePar: texte(200, "Recommandé par : 200 caractères au plus"),
    responsableId: z.preprocess(vide, z.uuid().optional()),
    prochaineAction: texte(200, "Prochaine action : 200 caractères au plus"),
    prochaineActionLe: z.preprocess(vide, dateJour.optional()),
    notes: texte(4000, "Notes : 4 000 caractères au plus"),
  })
  .refine((p) => p.type !== "personne" || p.nomFamille, {
    message: "Indiquez le nom de la personne",
    path: ["nomFamille"],
  })
  .refine((p) => p.type !== "societe" || p.raisonSociale, {
    message: "Indiquez la raison sociale",
    path: ["raisonSociale"],
  });
export type SaisieProspect = z.infer<typeof schemaProspect>;

export const schemaSansSuite = z.object({
  prospectId: z.uuid(),
  motif: z.string().trim().min(3, "Motif : 3 caractères au moins").max(500),
});

export const schemaProspectSeul = z.object({ prospectId: z.uuid() });

/** « Nouvelle opportunité » depuis la fiche du prospect. */
export const schemaOpportuniteProspect = z
  .object({
    prospectId: z.uuid(),
    service: z
      .string()
      .regex(/^(courtage|fiduciaire|informatique):[a-z0-9_]+$/, "Choisissez un service")
      .refine(
        (v) => {
          const [entite, code] = v.split(":") as [(typeof ENTITES)[number], string];
          return SERVICES_PAR_ENTITE[entite].some((s) => s.code === code);
        },
        { message: "Service inconnu" },
      ),
    titre: z.string().trim().min(3, "Titre : 3 caractères au moins").max(200),
    montantEstime: z.preprocess(
      vide,
      z.coerce.number().finite().min(0).max(1_000_000_000).optional(),
    ),
    echeanceSuivi: z.preprocess(vide, dateJour.optional()),
  })
  .transform(({ service, ...reste }) => {
    const [entite, code] = service.split(":") as [(typeof ENTITES)[number], string];
    return { ...reste, entite, service: code };
  });
export type SaisieOpportuniteProspect = z.output<typeof schemaOpportuniteProspect>;

// --- Liste ---------------------------------------------------------------------------------------

export const VUES_PROSPECTS = ["mes", "tous"] as const;
export const ETATS_PROSPECTS = ["ouverts", "convertis", "sans_suite", "tous"] as const;
export type EtatProspects = (typeof ETATS_PROSPECTS)[number];
export const LIBELLES_ETAT_PROSPECTS: Readonly<Record<EtatProspects, string>> = {
  ouverts: "En cours",
  convertis: "Convertis",
  sans_suite: "Sans suite",
  tous: "Tous",
};

const schemaFiltres = z.object({
  vue: z.enum(VUES_PROSPECTS).catch("mes"),
  etat: z.enum(ETATS_PROSPECTS).catch("ouverts"),
  entite: z.enum(ENTITES).optional().catch(undefined),
  origine: z.preprocess(vide, z.uuid().optional()).catch(undefined),
});
export type FiltresProspects = z.infer<typeof schemaFiltres>;

export function lireFiltresProspects(
  recherche: URLSearchParams | Record<string, string | string[] | undefined>,
): FiltresProspects {
  const brut =
    recherche instanceof URLSearchParams
      ? Object.fromEntries(recherche)
      : Object.fromEntries(
          Object.entries(recherche).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  return schemaFiltres.parse(brut);
}

export function parametresProspects(
  f: FiltresProspects,
  remplacer: Partial<Record<keyof FiltresProspects, string>> = {},
): Record<string, string> {
  const v: Record<string, string | undefined> = {
    vue: f.vue,
    etat: f.etat,
    entite: f.entite,
    origine: f.origine,
    ...remplacer,
  };
  return Object.fromEntries(
    Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

// --- Messages de la base -----------------------------------------------------------------------

const MESSAGES_BASE = [
  "Un prospect converti le reste : suivez désormais le client.",
  "Un prospect se convertit en ouvrant le client.",
  "Le responsable doit être un collaborateur actif.",
  "Choisissez une origine active.",
  "Ouvrez d'abord le client : une opportunité signée porte un client.",
  "Ce prospect est converti ou sans suite : plus de nouvelle opportunité.",
  "Ce prospect est déjà converti.",
  "Prospect introuvable.",
] as const;

export function messageProspect(erreur: unknown): string | null {
  const t = erreur instanceof Error ? erreur.message : String(erreur);
  const trouve = MESSAGES_BASE.find((m) => t.includes(m));
  if (trouve) return trouve;
  if (/row-level security/i.test(t)) {
    return "Vous n'avez pas accès à ce prospect ou à cette entité.";
  }
  return null;
}
