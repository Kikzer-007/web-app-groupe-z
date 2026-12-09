import { z } from "zod";
import type {
  CanalRelance,
  DemandePieceStatut,
  DestinataireRelance,
  DocumentCategorie,
  EcheanceStatut,
  EntiteCode,
  RelanceStatut,
  TypeEcheance,
} from "@/generated/prisma/enums";
import { CATEGORIES_DOCUMENT } from "@/lib/documents/regles";

/**
 * Échéances, relances et demandes de pièces (phase 3, étape 5) : libellés,
 * planification des relances, grille du calendrier, saisies zod, transitions
 * des demandes. Fonctions pures, testées dans tests/unit/echeances.test.ts.
 */

export const TYPES_ECHEANCE = [
  "echeance_police",
  "delai_resiliation",
  "tva",
  "bouclement",
  "declaration_fiscale",
  "renouvellement_contrat",
  "fin_contrat",
  "autre",
] as const satisfies readonly TypeEcheance[];

export const LIBELLES_TYPE_ECHEANCE: Readonly<Record<TypeEcheance, string>> = {
  echeance_police: "Échéance de police",
  delai_resiliation: "Délai de résiliation",
  tva: "Décompte TVA",
  bouclement: "Bouclement",
  declaration_fiscale: "Déclaration fiscale",
  renouvellement_contrat: "Renouvellement de contrat",
  fin_contrat: "Fin de contrat",
  autre: "Autre",
};

/** Types proposés par entité (une échéance « autre » est possible partout). */
export const TYPES_PAR_ENTITE: Readonly<Record<EntiteCode, readonly TypeEcheance[]>> = {
  courtage: ["echeance_police", "delai_resiliation", "autre"],
  fiduciaire: ["tva", "bouclement", "declaration_fiscale", "autre"],
  informatique: ["renouvellement_contrat", "fin_contrat", "autre"],
};

export const STATUTS_ECHEANCE = ["a_venir", "en_cours", "traitee", "annulee"] as const;
export const LIBELLES_STATUT_ECHEANCE: Readonly<Record<EcheanceStatut, string>> = {
  a_venir: "À venir",
  en_cours: "En cours",
  traitee: "Traitée",
  annulee: "Annulée",
};
export const STATUTS_ECHEANCE_OUVERTS: readonly EcheanceStatut[] = ["a_venir", "en_cours"];

export const LIBELLES_DESTINATAIRE: Readonly<Record<DestinataireRelance, string>> = {
  client: "Client",
  collaborateur: "Collaborateur",
};
export const LIBELLES_CANAL: Readonly<Record<CanalRelance, string>> = {
  courriel: "Courriel",
  portail: "Espace client",
  tache: "Tâche",
};
export const LIBELLES_STATUT_RELANCE: Readonly<Record<RelanceStatut, string>> = {
  prevue: "Prévue",
  envoyee: "Envoyée",
  echec: "Échec",
  annulee: "Annulée",
};

/** Jours avant l'échéance : J-30, J-10, J-3 pour le client ; J-7 et le jour J pour le collaborateur. */
export const JOURS_RELANCE: Readonly<Record<DestinataireRelance, readonly number[]>> = {
  client: [30, 10, 3],
  collaborateur: [7, 0],
};
export const CANAL_PAR_DESTINATAIRE: Readonly<Record<DestinataireRelance, CanalRelance>> = {
  client: "courriel",
  collaborateur: "tache",
};

export function ajouterJours(date: Date, jours: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + jours);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function jourUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export type RelancePlanifiee = {
  destinataire: DestinataireRelance;
  joursAvant: number;
  prevueLe: Date;
  canal: CanalRelance;
};

/**
 * Relances à prévoir pour une échéance. Celles dont la date est déjà passée
 * (échéance créée tard) ne sont pas créées : relancer pour hier n'a pas de sens.
 */
export function planifierRelances(
  echeance: { date: Date; relancesClient: boolean; relancesCollaborateur: boolean },
  aujourdhui: Date,
): RelancePlanifiee[] {
  const jour = jourUtc(aujourdhui);
  const destinataires: DestinataireRelance[] = [];
  if (echeance.relancesClient) destinataires.push("client");
  if (echeance.relancesCollaborateur) destinataires.push("collaborateur");
  return destinataires.flatMap((destinataire) =>
    JOURS_RELANCE[destinataire]
      .map((joursAvant) => ({
        destinataire,
        joursAvant,
        prevueLe: ajouterJours(echeance.date, -joursAvant),
        canal: CANAL_PAR_DESTINATAIRE[destinataire],
      }))
      .filter((r) => r.prevueLe.getTime() >= jour.getTime()),
  );
}

export type RelanceExistante = {
  id: string;
  destinataire: DestinataireRelance;
  joursAvant: number;
  prevueLe: Date;
  statut: RelanceStatut;
};

/**
 * Recalcul après modification : les relances déjà envoyées (ou en échec) sont
 * conservées telles quelles ; les prévues qui ne le sont plus sont annulées ;
 * les prévues dont la date change sont déplacées ; les nouvelles sont créées.
 */
export function recalculerRelances(
  existantes: readonly RelanceExistante[],
  planifiees: readonly RelancePlanifiee[],
): { aCreer: RelancePlanifiee[]; aDeplacer: { id: string; prevueLe: Date }[]; aAnnuler: string[] } {
  const cle = (r: { destinataire: DestinataireRelance; joursAvant: number }) =>
    `${r.destinataire}:${r.joursAvant}`;
  const parCle = new Map(existantes.map((r) => [cle(r), r]));
  const aCreer: RelancePlanifiee[] = [];
  const aDeplacer: { id: string; prevueLe: Date }[] = [];
  const voulues = new Set<string>();
  for (const p of planifiees) {
    voulues.add(cle(p));
    const e = parCle.get(cle(p));
    if (!e) {
      aCreer.push(p);
    } else if (e.statut === "prevue" && e.prevueLe.getTime() !== p.prevueLe.getTime()) {
      aDeplacer.push({ id: e.id, prevueLe: p.prevueLe });
    } else if (e.statut === "annulee") {
      aDeplacer.push({ id: e.id, prevueLe: p.prevueLe });
    }
  }
  const aAnnuler = existantes
    .filter((e) => e.statut === "prevue" && !voulues.has(cle(e)))
    .map((e) => e.id);
  return { aCreer, aDeplacer, aAnnuler };
}

/** Vrai si la relance est à envoyer aujourd'hui (ou en retard). */
export function relanceDue(relance: { statut: RelanceStatut; prevueLe: Date }, aujourdhui: Date) {
  return relance.statut === "prevue" && relance.prevueLe.getTime() <= jourUtc(aujourdhui).getTime();
}

const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

export function libelleMois(annee: number, mois: number): string {
  return `${MOIS[mois - 1] ?? ""} ${annee}`;
}

/** « AAAA-MM » du mois d'une date (UTC). */
export function cleMois(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function lireMois(cle: string): { annee: number; mois: number } {
  const [a, m] = cle.split("-").map(Number);
  return { annee: a ?? 1970, mois: m ?? 1 };
}

export function moisVoisin(cle: string, delta: 1 | -1): string {
  const { annee, mois } = lireMois(cle);
  const d = new Date(Date.UTC(annee, mois - 1 + delta, 1));
  return cleMois(d);
}

/** Bornes d'un mois : premier jour inclus, premier jour du mois suivant exclu. */
export function bornesMois(cle: string): { du: Date; au: Date } {
  const { annee, mois } = lireMois(cle);
  return { du: new Date(Date.UTC(annee, mois - 1, 1)), au: new Date(Date.UTC(annee, mois, 1)) };
}

export type JourGrille = { date: Date; iso: string; dansLeMois: boolean };

/** Semaines du lundi au dimanche couvrant le mois (5 ou 6 lignes). */
export function grilleMois(cle: string): JourGrille[][] {
  const { du, au } = bornesMois(cle);
  const decalage = (du.getUTCDay() + 6) % 7; // lundi = 0
  const debut = ajouterJours(du, -decalage);
  const semaines: JourGrille[][] = [];
  for (let d = debut; d.getTime() < au.getTime() || semaines.length === 0;) {
    const semaine: JourGrille[] = [];
    for (let i = 0; i < 7; i++) {
      semaine.push({ date: d, iso: d.toISOString().slice(0, 10), dansLeMois: d >= du && d < au });
      d = ajouterJours(d, 1);
    }
    semaines.push(semaine);
    if (d.getTime() >= au.getTime()) break;
  }
  return semaines;
}

export const JOURS_SEMAINE = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] as const;

/** Sujet et texte de la relance envoyée au client (jamais de données sensibles). */
export function messageRelanceClient(e: {
  libelle: string;
  date: Date;
  type: TypeEcheance;
  clientNom: string;
  entiteNom: string;
  joursAvant: number;
}): { sujet: string; texte: string } {
  const dateTexte = `${String(e.date.getUTCDate()).padStart(2, "0")}.${String(e.date.getUTCMonth() + 1).padStart(2, "0")}.${e.date.getUTCFullYear()}`;
  const quand = e.joursAvant === 0 ? "aujourd'hui" : `dans ${e.joursAvant} jours`;
  return {
    sujet: `Rappel : ${e.libelle} le ${dateTexte}`,
    texte: `Bonjour,\n\nVotre échéance « ${e.libelle} » (${LIBELLES_TYPE_ECHEANCE[e.type].toLowerCase()}) arrive ${quand}, le ${dateTexte}.\n\nVotre conseiller ${e.entiteNom} reste à votre disposition.\n\n${e.entiteNom} — Groupe Z`,
  };
}

/** Titre de la tâche créée pour le collaborateur. */
export function titreTacheRelance(e: { libelle: string; clientNom: string }, joursAvant: number) {
  return joursAvant === 0
    ? `Échéance aujourd'hui : ${e.libelle} (${e.clientNom})`
    : `Échéance dans ${joursAvant} jours : ${e.libelle} (${e.clientNom})`;
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const caseCochee = (v: unknown) => v === "1" || v === "on" || v === true;
const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;

export const schemaEcheance = z.object({
  clientNumero: z
    .string()
    .trim()
    .regex(/^(z-?)?\d{1,6}$/i, "Indiquez le numéro groupe du client (ex. Z-000123)")
    .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`),
  entite: z.enum(ENTITES, { message: "Choisissez une entité" }),
  type: z.enum(TYPES_ECHEANCE, { message: "Choisissez un type" }),
  libelle: z.string().trim().min(3, "Libellé : 3 caractères au moins").max(200),
  date: z.coerce.date({ message: "Indiquez la date de l'échéance" }),
  responsableId: z.preprocess(vide, z.string().min(1).max(64).optional()),
  relancesClient: z.preprocess(caseCochee, z.boolean()),
  relancesCollaborateur: z.preprocess(caseCochee, z.boolean()),
  referenceExterne: z.preprocess(vide, z.string().trim().max(100).optional()),
  notes: z.preprocess(vide, z.string().trim().max(2000).optional()),
});
export type SaisieEcheance = z.output<typeof schemaEcheance>;

export const schemaModificationEcheance = z.object({
  echeanceId: z.uuid(),
  libelle: z.string().trim().min(3, "Libellé : 3 caractères au moins").max(200),
  date: z.coerce.date({ message: "Indiquez la date de l'échéance" }),
  statut: z.enum(STATUTS_ECHEANCE),
  responsableId: z.preprocess(vide, z.string().min(1).max(64).optional()),
  relancesClient: z.preprocess(caseCochee, z.boolean()),
  relancesCollaborateur: z.preprocess(caseCochee, z.boolean()),
  notes: z.preprocess(vide, z.string().trim().max(2000).optional()),
});
export type SaisieModificationEcheance = z.output<typeof schemaModificationEcheance>;

export const schemaFiltresEcheances = z.object({
  vue: z.enum(["mois", "liste"]).catch("mois"),
  mois: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
  entite: z.enum(ENTITES).optional().catch(undefined),
  type: z.enum(TYPES_ECHEANCE).optional().catch(undefined),
  responsable: z.string().max(64).optional().catch(undefined),
  statut: z.enum(STATUTS_ECHEANCE).optional().catch(undefined),
  echeance: z.uuid().optional().catch(undefined),
});
export type FiltresEcheances = z.output<typeof schemaFiltresEcheances>;

export const STATUTS_DEMANDE = ["demandee", "deposee", "validee", "refusee"] as const;
export const LIBELLES_STATUT_DEMANDE: Readonly<Record<DemandePieceStatut, string>> = {
  demandee: "Demandée",
  deposee: "Déposée",
  validee: "Validée",
  refusee: "Refusée",
};

const TRANSITIONS_DEMANDE: Readonly<Record<DemandePieceStatut, readonly DemandePieceStatut[]>> = {
  demandee: ["deposee"],
  deposee: ["validee", "refusee"],
  validee: [],
  refusee: ["deposee"],
};

export function transitionDemandeAutorisee(de: DemandePieceStatut, vers: DemandePieceStatut) {
  return TRANSITIONS_DEMANDE[de].includes(vers);
}

export const schemaDemandePiece = z.object({
  clientId: z.uuid(),
  entite: z.enum(ENTITES, { message: "Choisissez une entité" }),
  libelle: z.string().trim().min(3, "Libellé : 3 caractères au moins").max(200),
  categorieAttendue: z.enum(CATEGORIES_DOCUMENT, { message: "Choisissez une catégorie" }),
  attenduePour: z.preprocess(vide, z.coerce.date().optional()),
  echeanceId: z.preprocess(vide, z.uuid().optional()),
});
export type SaisieDemandePiece = z.output<typeof schemaDemandePiece>;

export const schemaTraitementDemande = z
  .object({
    demandeId: z.uuid(),
    action: z.enum(["joindre", "valider", "refuser"]),
    documentId: z.preprocess(vide, z.uuid().optional()),
    commentaire: z.preprocess(
      vide,
      z.string().trim().min(3, "Commentaire : 3 caractères au moins").max(1000).optional(),
    ),
  })
  .refine((s) => s.action !== "joindre" || s.documentId, {
    message: "Choisissez le document déposé",
    path: ["documentId"],
  })
  .refine((s) => s.action !== "refuser" || s.commentaire, {
    message: "Indiquez le motif du refus",
    path: ["commentaire"],
  });
export type SaisieTraitementDemande = z.output<typeof schemaTraitementDemande>;

export const schemaRetour = z
  .string()
  .regex(/^\/(?!\/)[\w\-./?=&%]*$/)
  .catch("/echeances");

/** Catégorie attendue → type MIME ou catégorie compatible : seule la catégorie compte ici. */
export function documentCompatible(
  demande: { categorieAttendue: DocumentCategorie },
  document: { categorie: DocumentCategorie },
): boolean {
  return demande.categorieAttendue === "autre" || document.categorie === demande.categorieAttendue;
}
