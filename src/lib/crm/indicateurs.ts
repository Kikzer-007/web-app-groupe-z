import type { OpportuniteStatut } from "@/generated/prisma/enums";

/**
 * Indicateurs commerciaux (FMS lot 5, étape 5.5 ; plan § 6) : lecture des
 * lignes de `app_indicateurs_commerciaux` et taux dérivés. Fonctions pures,
 * testées dans tests/unit/indicateurs-commerciaux.test.ts.
 */

export type LigneIndicateur = {
  code: string;
  cle: string | null;
  nombre: unknown;
  montant: unknown;
};

export type Detail = { cle: string; nombre: number; montant: number | null };
type Total = { nombre: number; montant: number };

export type IndicateursCommerciaux = {
  prospectsNouveaux: number;
  prospectsParOrigine: Detail[];
  prospectsConvertis: number;
  /** Prospects de la période convertis depuis ÷ nouveaux prospects. */
  tauxConversion: number | null;
  offresEnvoyees: Total;
  offresAcceptees: Total;
  offresRefusees: Total;
  /** Acceptées ÷ (acceptées + refusées) : les offres répondues de la période. */
  tauxAcceptation: number | null;
  signatures: Total;
  /** Jours moyens de la détection à la signature, null sans signature. */
  delaiSignature: number | null;
  pertes: Detail[];
  /** Pipeline ouvert du jour, par étape. */
  pipeline: { statut: OpportuniteStatut; nombre: number; montant: number }[];
  pipelineOuvert: number;
  pipelinePondere: number;
};

const nb = (v: unknown) => (v === null || v === undefined ? null : Number(String(v)));
const ETAPES_OUVERTES: readonly OpportuniteStatut[] = ["detectee", "proposee", "offre_en_cours"];

export function lireIndicateurs(lignes: readonly LigneIndicateur[]): IndicateursCommerciaux {
  const de = (code: string) => lignes.filter((l) => l.code === code);
  const total = (code: string): Total => {
    const l = de(code)[0];
    return { nombre: nb(l?.nombre) ?? 0, montant: nb(l?.montant) ?? 0 };
  };
  const details = (code: string): Detail[] =>
    de(code)
      .map((l) => ({ cle: l.cle ?? "—", nombre: nb(l.nombre) ?? 0, montant: nb(l.montant) }))
      .sort((a, b) => b.nombre - a.nombre || a.cle.localeCompare(b.cle, "fr"));
  const parOrigine = details("prospects_nouveaux");
  const nouveaux = parOrigine.reduce((s, d) => s + d.nombre, 0);
  const convertis = total("prospects_convertis").nombre;
  const acceptees = total("offres_acceptees");
  const refusees = total("offres_refusees");
  const repondues = acceptees.nombre + refusees.nombre;
  const pipeline = ETAPES_OUVERTES.map((statut) => {
    const l = de("pipeline").find((x) => x.cle === statut);
    return { statut, nombre: nb(l?.nombre) ?? 0, montant: nb(l?.montant) ?? 0 };
  });
  const pondere = total("pipeline_pondere");
  return {
    prospectsNouveaux: nouveaux,
    prospectsParOrigine: parOrigine,
    prospectsConvertis: convertis,
    tauxConversion: nouveaux > 0 ? convertis / nouveaux : null,
    offresEnvoyees: total("offres_envoyees"),
    offresAcceptees: acceptees,
    offresRefusees: refusees,
    tauxAcceptation: repondues > 0 ? acceptees.nombre / repondues : null,
    signatures: total("signatures"),
    delaiSignature: nb(de("delai_signature")[0]?.nombre),
    pertes: details("pertes"),
    pipeline,
    pipelineOuvert: pipeline.reduce((s, p) => s + p.montant, 0),
    pipelinePondere: pondere.montant,
  };
}

/**
 * Une liste détaillée (origines, motifs) face à celle de l'année précédente :
 * toutes les clés des deux périodes, les plus fréquentes d'abord.
 */
export function comparerDetails(
  actuel: readonly Detail[],
  precedent: readonly Detail[],
): { cle: string; nombre: number; nombreN1: number; montant: number | null }[] {
  const cles = [...new Set([...actuel, ...precedent].map((d) => d.cle))];
  return cles
    .map((cle) => {
      const a = actuel.find((d) => d.cle === cle);
      return {
        cle,
        nombre: a?.nombre ?? 0,
        nombreN1: precedent.find((d) => d.cle === cle)?.nombre ?? 0,
        montant: a?.montant ?? null,
      };
    })
    .sort(
      (x, y) => y.nombre - x.nombre || y.nombreN1 - x.nombreN1 || x.cle.localeCompare(y.cle, "fr"),
    );
}

/** Un indicateur de synthèse : valeur de la période et de l'année précédente. */
export type LigneSynthese = {
  cle: string;
  libelle: string;
  format: "nombre" | "chf" | "pourcent" | "jours";
  valeur: number | null;
  /** Valeur de la même période l'année précédente (null : sans donnée). */
  valeurN1: number | null;
  /** Indicateur du jour, sans comparaison. */
  jour?: boolean;
  aide?: string;
};

export function synthese(i: IndicateursCommerciaux, n1: IndicateursCommerciaux): LigneSynthese[] {
  return [
    {
      cle: "prospects",
      libelle: "Nouveaux prospects",
      format: "nombre",
      valeur: i.prospectsNouveaux,
      valeurN1: n1.prospectsNouveaux,
    },
    {
      cle: "conversion",
      libelle: "Taux de conversion",
      format: "pourcent",
      valeur: i.tauxConversion,
      valeurN1: n1.tauxConversion,
      aide: "Prospects de la période devenus clients depuis ÷ nouveaux prospects.",
    },
    {
      cle: "offres_envoyees",
      libelle: "Offres envoyées",
      format: "nombre",
      valeur: i.offresEnvoyees.nombre,
      valeurN1: n1.offresEnvoyees.nombre,
    },
    {
      cle: "offres_envoyees_montant",
      libelle: "Montant des offres envoyées",
      format: "chf",
      valeur: i.offresEnvoyees.montant,
      valeurN1: n1.offresEnvoyees.montant,
    },
    {
      cle: "offres_acceptees",
      libelle: "Offres acceptées",
      format: "nombre",
      valeur: i.offresAcceptees.nombre,
      valeurN1: n1.offresAcceptees.nombre,
    },
    {
      cle: "offres_acceptees_montant",
      libelle: "Montant des offres acceptées",
      format: "chf",
      valeur: i.offresAcceptees.montant,
      valeurN1: n1.offresAcceptees.montant,
    },
    {
      cle: "offres_refusees",
      libelle: "Offres refusées",
      format: "nombre",
      valeur: i.offresRefusees.nombre,
      valeurN1: n1.offresRefusees.nombre,
    },
    {
      cle: "offres_refusees_montant",
      libelle: "Montant des offres refusées",
      format: "chf",
      valeur: i.offresRefusees.montant,
      valeurN1: n1.offresRefusees.montant,
    },
    {
      cle: "acceptation",
      libelle: "Taux d'acceptation",
      format: "pourcent",
      valeur: i.tauxAcceptation,
      valeurN1: n1.tauxAcceptation,
      aide: "Offres acceptées ÷ offres acceptées ou refusées dans la période.",
    },
    {
      cle: "signatures",
      libelle: "Opportunités signées",
      format: "nombre",
      valeur: i.signatures.nombre,
      valeurN1: n1.signatures.nombre,
    },
    {
      cle: "delai",
      libelle: "Délai moyen jusqu'à la signature",
      format: "jours",
      valeur: i.delaiSignature,
      valeurN1: n1.delaiSignature,
      aide: "De la détection de l'opportunité à sa signature.",
    },
    {
      cle: "pipeline_pondere",
      libelle: "Pipeline pondéré (aujourd'hui)",
      format: "chf",
      valeur: i.pipelinePondere,
      valeurN1: null,
      jour: true,
      aide: "Montant estimé des opportunités ouvertes × probabilité de l'étape.",
    },
  ];
}
