import { z } from "zod";
import type {
  DocumentCategorie,
  PlacementAffiliation,
  StatutPiecePermanente,
  TypeAffiliation,
} from "@/generated/prisma/enums";
import { CATEGORIES_DOCUMENT } from "@/lib/documents/regles";

/**
 * Dossier permanent de la fiduciaire (évolution du 14.12.2026) : numéros
 * d'entreprise, affiliations sociales et pièces permanentes. Règles pures
 * (libellés, saisies zod, résumé des pièces), testées dans
 * tests/unit/dossier-permanent.test.ts.
 */

export const TYPES_AFFILIATION = [
  "laa",
  "laa_complementaire",
  "indemnites_journalieres",
  "allocations_familiales",
  "prevoyance_professionnelle",
] as const satisfies readonly TypeAffiliation[];

export const LIBELLES_TYPE_AFFILIATION: Readonly<Record<TypeAffiliation, string>> = {
  laa: "Assurance accidents (LAA)",
  laa_complementaire: "Accidents complémentaire (LAAC)",
  indemnites_journalieres: "Indemnités journalières maladie",
  allocations_familiales: "Caisse d'allocations familiales",
  prevoyance_professionnelle: "Prévoyance professionnelle (LPP)",
};

/** Sigles affichés dans les listes compactes. */
export const SIGLES_TYPE_AFFILIATION: Readonly<Record<TypeAffiliation, string>> = {
  laa: "LAA",
  laa_complementaire: "LAAC",
  indemnites_journalieres: "IJM",
  allocations_familiales: "AF",
  prevoyance_professionnelle: "LPP",
};

/** Les allocations familiales ne se répartissent pas entre employé et employeur sur le formulaire. */
export const TYPES_SANS_TAUX: readonly TypeAffiliation[] = ["allocations_familiales"];

export const PLACEMENTS = [
  "groupe",
  "externe",
  "inconnu",
] as const satisfies readonly PlacementAffiliation[];

export const LIBELLES_PLACEMENT: Readonly<Record<PlacementAffiliation, string>> = {
  groupe: "Chez nous (courtage du groupe)",
  externe: "Externe",
  inconnu: "Non renseigné",
};

/** « a_verifier » : aucune ligne n'existe encore pour la rubrique. */
export type EtatPiece = StatutPiecePermanente | "a_verifier";

export const ETATS_PIECE = [
  "a_verifier",
  "fournie",
  "manquante",
  "non_concernee",
] as const satisfies readonly EtatPiece[];

export const LIBELLES_ETAT_PIECE: Readonly<Record<EtatPiece, string>> = {
  a_verifier: "À vérifier",
  fournie: "Fournie",
  manquante: "Manquante",
  non_concernee: "Non concernée",
};

/**
 * Liste de départ des pièces permanentes (décision du 14.12.2026 : une liste
 * propre, sans la numérotation des dossiers du serveur, tenue ensuite par la
 * direction). Le seed la charge sans écraser les changements de la direction.
 */
export const RUBRIQUES_DEPART: ReadonlyArray<{
  code: string;
  libelle: string;
  description?: string;
  categorieDocument: DocumentCategorie;
}> = [
  {
    code: "extrait_rc",
    libelle: "Extrait du registre du commerce",
    categorieDocument: "identite",
  },
  {
    code: "constitution",
    libelle: "Acte constitutif de la société",
    categorieDocument: "contrat",
  },
  {
    code: "statuts",
    libelle: "Statuts",
    description: "Version en vigueur",
    categorieDocument: "contrat",
  },
  {
    code: "assujettissement_tva",
    libelle: "Assujettissement à la TVA",
    description: "Décision de l'AFC, méthode de décompte",
    categorieDocument: "fiscal",
  },
  { code: "contrats_bancaires", libelle: "Contrats bancaires", categorieDocument: "contrat" },
  { code: "contrats_leasing", libelle: "Contrats de leasing", categorieDocument: "contrat" },
  {
    code: "biens_immobiliers",
    libelle: "Biens immobiliers",
    description: "Actes d'achat, baux, hypothèques",
    categorieDocument: "contrat",
  },
  { code: "contrats_divers", libelle: "Contrats divers", categorieDocument: "contrat" },
  { code: "reglement_personnel", libelle: "Règlement du personnel", categorieDocument: "autre" },
  {
    code: "pv_assemblee",
    libelle: "Procès-verbaux d'assemblée générale",
    categorieDocument: "autre",
  },
  {
    code: "organe_revision",
    libelle: "Organe de révision",
    description: "Mandat de révision ou renonciation (opting-out)",
    categorieDocument: "contrat",
  },
];

// ---------------------------------------------------------------------------
// Saisies
// ---------------------------------------------------------------------------

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texteOptionnel = (max: number) => z.preprocess(vide, z.string().trim().max(max).optional());

/**
 * Taux en pour cent : « 1,25 », « 1.25 » ou « 1.25 % », entre 0 et 100,
 * trois décimales au plus. Vide : non renseigné.
 */
export const schemaTaux = z.preprocess(
  (v) => {
    if (typeof v !== "string") {
      return v;
    }
    const net = v.replace(/%/g, "").replace(/\s/g, "").replace(",", ".");
    return net === "" ? undefined : net;
  },
  z
    .string()
    .regex(/^\d{1,3}(\.\d{1,3})?$/, "Taux : un nombre en pour cent, ex. 1,25")
    .refine((v) => Number(v) <= 100, "Taux : 100 % au plus")
    .optional(),
);

/**
 * Lien vers le portail de l'assureur : http ou https seulement (jamais
 * javascript: ni data:). « www.exemple.ch » devient « https://www.exemple.ch ».
 */
export const schemaLien = z.preprocess(
  (v) => {
    if (typeof v !== "string") {
      return v;
    }
    const net = v.trim();
    if (net === "") {
      return undefined;
    }
    return /^[a-z][a-z0-9+.-]*:/i.test(net) ? net : `https://${net}`;
  },
  z
    .url({
      protocol: /^https?$/,
      hostname: z.regexes.domain,
      message: "Lien : une adresse web, ex. https://www.assureur.ch",
    })
    .max(500, "Lien : 500 caractères au plus")
    .optional(),
);

export const schemaDonneesEntreprise = z.object({
  clientId: z.uuid(),
  numeroRc: texteOptionnel(40),
  numeroRee: texteOptionnel(40),
  caisseCompensation: texteOptionnel(120),
  numeroMembreAvs: texteOptionnel(40),
  communeTravail: texteOptionnel(80),
});
export type SaisieDonneesEntreprise = z.output<typeof schemaDonneesEntreprise>;

export const schemaAffiliation = z.object({
  clientId: z.uuid(),
  /** Absent : nouvelle affiliation ; présent : modification. */
  id: z.preprocess(vide, z.uuid().optional()),
  type: z.enum(TYPES_AFFILIATION, { message: "Choisissez le type d'assurance" }),
  assureur: z
    .string()
    .trim()
    .min(2, "Assureur : 2 caractères au moins")
    .max(200, "Assureur : 200 caractères au plus"),
  numeroAssureur: texteOptionnel(40),
  numeroClient: texteOptionnel(40),
  numeroContrat: texteOptionnel(40),
  tauxEmploye: schemaTaux,
  tauxEmployeur: schemaTaux,
  placement: z.enum(PLACEMENTS).catch("inconnu"),
  lien: schemaLien,
  remarque: texteOptionnel(500),
});
export type SaisieAffiliation = z.output<typeof schemaAffiliation>;

export const schemaSuppressionAffiliation = z.object({ clientId: z.uuid(), id: z.uuid() });

export const schemaPiece = z
  .object({
    clientId: z.uuid(),
    rubriqueId: z.uuid(),
    etat: z.enum(ETATS_PIECE, { message: "Choisissez l'état de la pièce" }),
    documentId: z.preprocess(vide, z.uuid().optional()),
    remarque: texteOptionnel(500),
  })
  .refine((s) => s.etat !== "non_concernee" || !s.documentId, {
    message: "Une pièce non concernée ne porte pas de document",
    path: ["documentId"],
  })
  .refine((s) => s.etat === "fournie" || s.etat === "non_concernee" || !s.documentId, {
    message: "Rattachez un document seulement à une pièce fournie",
    path: ["documentId"],
  });
export type SaisiePiece = z.output<typeof schemaPiece>;

export const schemaRubrique = z.object({
  /** Absent : nouvelle rubrique ; présent : modification. */
  id: z.preprocess(vide, z.uuid().optional()),
  libelle: z
    .string()
    .trim()
    .min(3, "Libellé : 3 caractères au moins")
    .max(120, "Libellé : 120 caractères au plus"),
  description: texteOptionnel(300),
  categorieDocument: z.enum(CATEGORIES_DOCUMENT, { message: "Choisissez une catégorie" }),
  ordre: z.coerce
    .number({ message: "Ordre : un nombre entier" })
    .int("Ordre : un nombre entier")
    .min(0, "Ordre : 0 ou plus")
    .max(9999),
  active: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});
export type SaisieRubrique = z.output<typeof schemaRubrique>;

/**
 * Code stable d'une rubrique créée par la direction, dérivé du libellé
 * (minuscules, sans accents, tirets bas) ; `pris` évite les doublons.
 */
export function codeRubrique(libelle: string, pris: ReadonlySet<string>): string {
  const base =
    libelle
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^(\d)/, "r_$1")
      .slice(0, 40) || "rubrique";
  const debut = /^[a-z]/.test(base) ? base : `r_${base}`;
  let code = debut.length < 2 ? `${debut}_r` : debut;
  let n = 2;
  while (pris.has(code)) {
    code = `${debut.slice(0, 40)}_${n}`;
    n += 1;
  }
  return code;
}

// ---------------------------------------------------------------------------
// Résumé
// ---------------------------------------------------------------------------

type RubriqueResume = { id: string; active: boolean; ordre: number; libelle: string };
type PieceResume = { rubriqueId: string; statut: StatutPiecePermanente };

export type LignePiece<R extends RubriqueResume, P extends PieceResume> = {
  rubrique: R;
  piece: P | null;
  etat: EtatPiece;
};

export type ComptesPieces = Record<EtatPiece, number> & { total: number; attendues: number };

/**
 * Lignes du dossier permanent d'un client : chaque rubrique active, plus les
 * rubriques désactivées qui portent déjà une pièce (l'historique reste
 * visible), dans l'ordre de la liste. Les « attendues » excluent les pièces
 * non concernées.
 */
export function resumerPieces<R extends RubriqueResume, P extends PieceResume>(
  rubriques: readonly R[],
  pieces: readonly P[],
): { lignes: LignePiece<R, P>[]; comptes: ComptesPieces } {
  const parRubrique = new Map(pieces.map((p) => [p.rubriqueId, p]));
  const lignes = rubriques
    .filter((r) => r.active || parRubrique.has(r.id))
    .toSorted((a, b) => a.ordre - b.ordre || a.libelle.localeCompare(b.libelle, "fr"))
    .map((rubrique) => {
      const piece = parRubrique.get(rubrique.id) ?? null;
      return { rubrique, piece, etat: piece ? piece.statut : ("a_verifier" as const) };
    });
  const comptes: ComptesPieces = {
    a_verifier: 0,
    fournie: 0,
    manquante: 0,
    non_concernee: 0,
    total: lignes.length,
    attendues: 0,
  };
  for (const l of lignes) {
    comptes[l.etat] += 1;
  }
  comptes.attendues = comptes.total - comptes.non_concernee;
  return { lignes, comptes };
}

/** Taux affiché à la suisse : « 1,25 % », ou « — » s'il manque. */
export function formaterTaux(taux: { toString(): string } | number | null | undefined): string {
  if (taux === null || taux === undefined) {
    return "—";
  }
  const n = Number(taux.toString());
  return `${n.toLocaleString("fr-CH", { maximumFractionDigits: 3 })} %`;
}

/** Une affiliation « externe » est mise en avant, sans autre effet (décision du 14.12.2026). */
export function estExterne(a: { placement: PlacementAffiliation }): boolean {
  return a.placement === "externe";
}
