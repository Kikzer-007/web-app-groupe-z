import { z } from "zod";
import type { EntiteCode, OpportuniteStatut } from "@/generated/prisma/enums";

/**
 * Référentiels du pipeline (FMS lot 5, étape 5.4 ; plan § 5.5, D14) : les
 * cinq codes d'étape restent, leur libellé et leur probabilité se règlent par
 * entité ; origines des prospects et motifs de perte se tiennent en liste.
 * Fonctions pures, testées dans tests/unit/crm.test.ts.
 */

export type Etape = { libelle: string; probabilite: number };
export type EtapesEntite = Readonly<Record<OpportuniteStatut, Etape>>;

export const ETAPES_DEFAUT: EtapesEntite = {
  detectee: { libelle: "Détectée", probabilite: 10 },
  proposee: { libelle: "Proposée", probabilite: 30 },
  offre_en_cours: { libelle: "Offre en cours", probabilite: 60 },
  signee: { libelle: "Signée", probabilite: 100 },
  perdue: { libelle: "Perdue", probabilite: 0 },
};

/** Étapes réglables : signée vaut toujours 100 %, perdue 0 %. */
export const STATUTS_PROBABILITE_LIBRE: readonly OpportuniteStatut[] = [
  "detectee",
  "proposee",
  "offre_en_cours",
];

export type Etapes = Readonly<Partial<Record<EntiteCode, EtapesEntite>>>;

/** Lignes de `etape_pipeline` → étapes par entité, les valeurs par défaut comblant les trous. */
export function regrouperEtapes(
  lignes: readonly {
    entite: EntiteCode;
    statut: OpportuniteStatut;
    libelle: string;
    probabilite: number;
  }[],
): Etapes {
  const resultat: Partial<Record<EntiteCode, Record<OpportuniteStatut, Etape>>> = {};
  for (const l of lignes) {
    const e = (resultat[l.entite] ??= { ...ETAPES_DEFAUT });
    e[l.statut] = { libelle: l.libelle, probabilite: l.probabilite };
  }
  return resultat;
}

export function etapesDe(etapes: Etapes, entite: EntiteCode): EtapesEntite {
  return etapes[entite] ?? ETAPES_DEFAUT;
}

/**
 * Libellé d'une colonne quand le tableau montre plusieurs entités : le leur
 * s'ils concordent, sinon le libellé de départ.
 */
export function libelleCommun(
  etapes: Etapes,
  entites: readonly EntiteCode[],
  statut: OpportuniteStatut,
): string {
  const libelles = new Set(entites.map((e) => etapesDe(etapes, e)[statut].libelle));
  return libelles.size === 1 ? [...libelles][0]! : ETAPES_DEFAUT[statut].libelle;
}

/** Montant pondéré : montant estimé × probabilité de l'étape. */
export function montantPondere(montant: number | null, probabilite: number): number {
  return montant === null ? 0 : Math.round(montant * probabilite) / 100;
}

// --- Saisies (Administration → Pipeline et CRM) --------------------------------------------------

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;
const STATUTS = ["detectee", "proposee", "offre_en_cours", "signee", "perdue"] as const;

const probabilite = z.coerce
  .number("Probabilité : un nombre de 0 à 100")
  .int("Probabilité : un nombre entier")
  .min(0, "Probabilité : 0 au moins")
  .max(100, "Probabilité : 100 au plus");

/** Les cinq étapes d'une entité, d'un seul formulaire. */
export const schemaEtapes = z
  .object({
    entite: z.enum(ENTITES),
    ...Object.fromEntries(
      STATUTS.map((s) => [
        `libelle_${s}`,
        z
          .string()
          .trim()
          .min(1, "Chaque étape a un libellé")
          .max(60, "Libellé : 60 caractères au plus"),
      ]),
    ),
    ...Object.fromEntries(STATUTS_PROBABILITE_LIBRE.map((s) => [`probabilite_${s}`, probabilite])),
  })
  .transform((v) => {
    const brut = v as Record<string, unknown>;
    return {
      entite: v.entite,
      etapes: STATUTS.map((statut) => ({
        statut,
        libelle: brut[`libelle_${statut}`] as string,
        probabilite:
          statut === "signee"
            ? 100
            : statut === "perdue"
              ? 0
              : (brut[`probabilite_${statut}`] as number),
      })),
    };
  })
  .refine(
    (v) => {
      const p = Object.fromEntries(v.etapes.map((e) => [e.statut, e.probabilite]));
      return p["detectee"]! <= p["proposee"]! && p["proposee"]! <= p["offre_en_cours"]!;
    },
    { message: "Les probabilités croissent d'une étape à l'autre" },
  );
export type SaisieEtapes = z.output<typeof schemaEtapes>;

/** Une ligne d'origine ou de motif de perte : libellé, ordre, actif. */
export const schemaReferentiel = z.object({
  id: z.preprocess(vide, z.uuid().optional()),
  libelle: z
    .string()
    .trim()
    .min(1, "Indiquez le libellé")
    .max(120, "Libellé : 120 caractères au plus"),
  ordre: z.preprocess(vide, z.coerce.number().int().min(0).max(999).optional()),
  actif: z.preprocess((v) => v === "on" || v === "1" || v === "true", z.boolean()),
});
export type SaisieReferentiel = z.output<typeof schemaReferentiel>;

/** Code technique d'un libellé saisi (« Salon ou événement » → « salon_ou_evenement »). */
export function codeDepuisLibelle(libelle: string): string {
  const code = libelle
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return code || "valeur";
}

export function messageCrm(erreur: unknown): string | null {
  const t = erreur instanceof Error ? erreur.message : String(erreur);
  if (/Unique constraint|unique/i.test(t) && /libelle/i.test(t)) {
    return "Ce libellé existe déjà.";
  }
  if (/Foreign key|foreign key|violates foreign key/i.test(t)) {
    return "Cette valeur est utilisée : désactivez-la plutôt.";
  }
  if (/row-level security/i.test(t)) {
    return "Vous ne pouvez pas modifier ces réglages.";
  }
  const m = /Choisissez un motif de perte actif\./.exec(t);
  return m ? m[0] : null;
}
