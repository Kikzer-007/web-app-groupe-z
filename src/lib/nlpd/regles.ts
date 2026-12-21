import { z } from "zod";
import type { DocumentCategorie, PointDepartConservation } from "@/generated/prisma/enums";
import { CATEGORIES_DOCUMENT } from "@/lib/documents/regles";

/**
 * Règles pures de la nLPD : durées de conservation, échéances, plan
 * d'effacement (ce qui est effacé, ce qui est conservé et jusqu'à quand),
 * anonymisation de la fiche. Testées unitairement ; appliquées par le service
 * sous RLS. Décisions : docs/questions.md Q15 et Q18.
 */

export type DureeConservation = {
  categorie: DocumentCategorie;
  dureeMois: number;
  baseLegale: string;
  pointDepart: PointDepartConservation;
};

export const POINTS_DEPART = [
  "fin_relation",
  "date_document",
] as const satisfies readonly PointDepartConservation[];
export const LIBELLES_POINT_DEPART: Readonly<Record<PointDepartConservation, string>> = {
  fin_relation: "fin de la relation",
  date_document: "date du document",
};

/** Ajoute des mois à une date (UTC, minuit), en fin de mois si besoin. */
export function ajouterMois(date: Date, mois: number): Date {
  const resultat = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + mois, 1, 0, 0, 0, 0),
  );
  const dernierJour = new Date(
    Date.UTC(resultat.getUTCFullYear(), resultat.getUTCMonth() + 1, 0),
  ).getUTCDate();
  resultat.setUTCDate(Math.min(date.getUTCDate(), dernierJour));
  return resultat;
}

/** Minuit UTC du jour d'une date (comparable aux colonnes `date`). */
export function jourUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Échéance de conservation d'un document : point de départ (date du document
 * ou fin de la relation) + durée. Sans fin de relation connue, la relation
 * finit le jour de l'effacement.
 */
export function echeanceConservation(
  duree: DureeConservation,
  document: { createdAt: Date },
  finRelation: Date | null,
  aujourdhui: Date,
): Date {
  const depart =
    duree.pointDepart === "date_document" ? document.createdAt : (finRelation ?? aujourdhui);
  return ajouterMois(jourUtc(depart), duree.dureeMois);
}

/** Fin de la relation : la dernière date `jusqua` des entités, si toutes sont terminées. */
export function finRelation(
  entites: readonly { statut: string; jusqua: Date | null }[],
): Date | null {
  if (entites.length === 0 || entites.some((e) => e.statut !== "termine" || !e.jusqua)) {
    return null;
  }
  return entites.reduce<Date | null>(
    (max, e) => (e.jusqua && (!max || e.jusqua > max) ? e.jusqua : max),
    null,
  );
}

export type DocumentAPlanifier = {
  id: string;
  nom: string;
  categorie: DocumentCategorie;
  createdAt: Date;
  supprimeLe: Date | null;
};

export type LignePlan =
  | { type: "document"; id: string; nom: string; categorie: DocumentCategorie; decision: "efface" }
  | {
      type: "document";
      id: string;
      nom: string;
      categorie: DocumentCategorie;
      decision: "conserve";
      jusquau: Date;
      baseLegale: string;
    }
  | { type: "table"; table: TableEffacee; nombre: number; decision: "efface" }
  | { type: "fiche"; decision: "anonymisee" }
  | { type: "journal"; nombre: number; decision: "pseudonymise" };

export const TABLES_EFFACEES = [
  "activite",
  "tache_commentaire",
  "tache",
  "consentement",
  "client_lien",
  "identifiant_externe",
  "affectation",
  // Phase 3.
  "evenement_metier",
  "declenchement_regle",
  "opportunite",
  "offre",
  "offre_ligne",
  "echeance",
  "relance",
  "demande_piece",
  "element_validation",
  "ordre_externe",
  // Demandes clients (FMS lot 5, étape 5.2) : effacées avec le client.
  "demande_client",
  // Prospect converti (étape 5.3) : effacé avec le client.
  "prospect",
  // Dossier permanent (14.12.2026).
  "donnees_entreprise",
  "affiliation_sociale",
  "piece_permanente",
  // Accès en ligne (14.12.2026).
  "acces",
  // Mandats (FMS lot 1).
  "mandat",
  "mandat_prestation",
  "mandat_membre",
  // Processus lancés sur les mandats (FMS lot 2, étape 2.3).
  "processus",
  // Budgets des mandats (FMS lot 3, étape 3.0).
  "budget_mandat",
  // Seuils de budget franchis (FMS lot 3, étape 3.4).
  "alerte_budget",
  // Honoraires facturés (FMS lot 3, étape 3.1) : pièces comptables, détachés
  // du client (L3-7), gardés sans mandat, numéro ni remarque.
  "honoraire",
  // Heures saisies (FMS lot 2, étape 2.5) : détachées du client, gardées sans
  // commentaire pour le temps de travail des collaborateurs.
  "saisie_temps",
  // Contrôles qualité (FMS lot 5, étape 5.0) : détachés, sans commentaire.
  "controle",
  // Anomalies (FMS lot 5, étape 5.1) : gardées pour les statistiques par cause, sans description.
  "anomalie",
  // Contacts (FMS lot 1, étape 1.7) : les liens, et les contacts qui ne sont
  // plus liés à personne.
  "contact_client",
  "contact",
] as const;
export type TableEffacee = (typeof TABLES_EFFACEES)[number];
export const LIBELLES_TABLE: Readonly<Record<TableEffacee, string>> = {
  activite: "Activités",
  tache_commentaire: "Commentaires des tâches",
  tache: "Tâches",
  consentement: "Consentements",
  client_lien: "Liens entre clients",
  identifiant_externe: "Identifiants externes",
  affectation: "Affectations de conseillers",
  evenement_metier: "Événements métier",
  declenchement_regle: "Déclenchements de règles",
  opportunite: "Opportunités",
  offre: "Offres",
  offre_ligne: "Lignes d'offre",
  echeance: "Échéances",
  demande_client: "Demandes du client",
  prospect: "Prospect d'origine",
  relance: "Relances",
  demande_piece: "Demandes de pièces",
  element_validation: "Éléments de validation",
  ordre_externe: "Ordres externes",
  donnees_entreprise: "Numéros d'entreprise",
  affiliation_sociale: "Assurances sociales",
  piece_permanente: "Pièces permanentes",
  acces: "Accès en ligne",
  mandat: "Mandats",
  mandat_prestation: "Prestations des mandats",
  mandat_membre: "Équipes des mandats",
  processus: "Processus des mandats",
  budget_mandat: "Budgets des mandats",
  alerte_budget: "Dépassements de budget",
  honoraire: "Honoraires facturés (détachés du client, sans numéro de facture)",
  saisie_temps: "Heures saisies (détachées du client, sans commentaire)",
  controle: "Contrôles qualité (détachés du client, sans commentaire)",
  anomalie: "Anomalies qualité (détachées du client, sans description)",
  contact_client: "Liens avec les contacts",
  contact: "Contacts sans autre client",
};

export type Comptages = Record<TableEffacee, number> & { journal: number };

/**
 * Plan d'effacement : la fiche est anonymisée ; les lignes des tables liées
 * sont effacées ; chaque document est effacé ou conservé jusqu'à l'échéance
 * de sa catégorie (base légale) ; le journal est pseudonymisé.
 */
export function planifierEffacement(
  donnees: {
    documents: readonly DocumentAPlanifier[];
    comptages: Comptages;
    entites: readonly { statut: string; jusqua: Date | null }[];
  },
  durees: readonly DureeConservation[],
  aujourdhui: Date,
): LignePlan[] {
  const fin = finRelation(donnees.entites);
  const parCategorie = new Map(durees.map((d) => [d.categorie, d]));
  const lignes: LignePlan[] = [{ type: "fiche", decision: "anonymisee" }];
  for (const table of TABLES_EFFACEES) {
    lignes.push({ type: "table", table, nombre: donnees.comptages[table], decision: "efface" });
  }
  for (const document of donnees.documents) {
    const duree = parCategorie.get(document.categorie);
    if (!duree || document.supprimeLe) {
      // Sans durée connue, ou déjà supprimé logiquement : effacé.
      lignes.push({
        type: "document",
        id: document.id,
        nom: document.nom,
        categorie: document.categorie,
        decision: "efface",
      });
      continue;
    }
    const jusquau = echeanceConservation(duree, document, fin, aujourdhui);
    if (jusquau.getTime() > jourUtc(aujourdhui).getTime()) {
      lignes.push({
        type: "document",
        id: document.id,
        nom: document.nom,
        categorie: document.categorie,
        decision: "conserve",
        jusquau,
        baseLegale: duree.baseLegale,
      });
    } else {
      lignes.push({
        type: "document",
        id: document.id,
        nom: document.nom,
        categorie: document.categorie,
        decision: "efface",
      });
    }
  }
  lignes.push({ type: "journal", nombre: donnees.comptages.journal, decision: "pseudonymise" });
  return lignes;
}

/** `partiel` si une conservation court encore, `termine` sinon. */
export function statutApresEffacement(plan: readonly LignePlan[]): "termine" | "partiel" {
  return plan.some((l) => l.type === "document" && l.decision === "conserve")
    ? "partiel"
    : "termine";
}

/** Première échéance de conservation encore ouverte (tâche de purge). */
export function prochaineEcheance(plan: readonly LignePlan[]): Date | null {
  return plan.reduce<Date | null>(
    (min, l) =>
      l.type === "document" && l.decision === "conserve" && (!min || l.jusquau < min)
        ? l.jusquau
        : min,
    null,
  );
}

/** Fiche anonymisée : seuls le numéro groupe, le type et le statut subsistent. */
export function ficheAnonymisee(numeroGroupe: string) {
  return {
    nom: `Client effacé ${numeroGroupe}`,
    statut: "efface" as const,
    prenom: null,
    nomFamille: null,
    dateNaissance: null,
    sexe: null,
    raisonSociale: null,
    ide: null,
    formeJuridique: null,
    email: null,
    telephone: null,
    adresseRue: null,
    adresseNumero: null,
    adresseComplement: null,
    npa: null,
    localite: null,
    canton: null,
    pays: "CH",
    remarques: null,
  };
}

/** Nom neutre d'un document conservé après effacement (l'identité ne doit plus apparaître). */
export function nomDocumentConserve(categorie: DocumentCategorie, index: number): string {
  return `document-conserve-${categorie}-${String(index + 1).padStart(2, "0")}`;
}

export const schemaMotif = z
  .string()
  .trim()
  .min(10, "Indiquez le motif (10 caractères au moins)")
  .max(1000, "Motif trop long (1000 caractères au plus)");

/** « Z-000042 », « z-42 » ou « 42 » → « Z-000042 ». */
export const schemaNumeroGroupe = z
  .string()
  .trim()
  .regex(/^(?:[zZ]-?)?\d{1,6}$/, "Numéro groupe attendu (ex. Z-000042)")
  .transform((v) => `Z-${v.replace(/^[zZ]-?/, "").padStart(6, "0")}`);

export const schemaExport = z.object({ motif: schemaMotif });

export const schemaEffacement = z.object({
  clientId: z.uuid(),
  motif: schemaMotif,
  confirmation: z.literal("on", { message: "Cochez la case de confirmation" }),
});
export type SaisieEffacement = z.infer<typeof schemaEffacement>;

export const schemaDuree = z.object({
  categorie: z.enum(CATEGORIES_DOCUMENT),
  dureeMois: z.coerce.number().int().min(1, "1 mois au moins").max(600, "50 ans au plus"),
  baseLegale: z.string().trim().min(3, "Indiquez la base légale").max(200),
  pointDepart: z.enum(POINTS_DEPART),
});
export type SaisieDuree = z.infer<typeof schemaDuree>;
