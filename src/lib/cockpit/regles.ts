import { z } from "zod";
import type { EntiteCode } from "@/generated/prisma/enums";
import { bornesMois } from "@/lib/capacite/regles";
import { bornesPeriode, libellePeriode, periodeDe, periodeDecalee } from "@/lib/processus/regles";

/**
 * Cockpit (FMS lot 4, étape 4.2 ; plan § 6) : périodes, indicateurs dérivés
 * des totaux renvoyés par la base (`app_indicateurs_cockpit`), tuiles et
 * liens vers les listes filtrées. Fonctions pures.
 */

export const TYPES_PERIODE = ["mois", "trimestre", "annee"] as const;
export type TypePeriode = (typeof TYPES_PERIODE)[number];

const RECURRENCE = { mois: "mensuelle", trimestre: "trimestrielle", annee: "annuelle" } as const;

export type Periode = {
  type: TypePeriode;
  /** « 2026-12 », « 2026-T4 » ou « 2026 ». */
  code: string;
  libelle: string;
  /** Bornes incluses (minuit UTC). */
  du: Date;
  au: Date;
};

export function periode(type: TypePeriode, code: string): Periode {
  const b = bornesPeriode(code);
  return {
    type,
    code,
    libelle: libellePeriode(code),
    du: b.du,
    au: new Date(b.au.getTime() - 86_400_000),
  };
}

/** La même période, un an plus tôt (L4-7). */
export function periodeN1(p: Periode): Periode {
  const decalage = { mois: -12, trimestre: -4, annee: -1 }[p.type];
  return periode(p.type, periodeDecalee(RECURRENCE[p.type], p.code, decalage));
}

export function periodeVoisine(p: Periode, delta: number): Periode {
  return periode(p.type, periodeDecalee(RECURRENCE[p.type], p.code, delta));
}

const MOTIFS: Record<TypePeriode, RegExp> = {
  mois: /^\d{4}-(0[1-9]|1[0-2])$/,
  trimestre: /^\d{4}-T[1-4]$/,
  annee: /^\d{4}$/,
};

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const schemaFiltres = z.object({
  type: z.enum(TYPES_PERIODE).catch("mois"),
  p: z.preprocess(vide, z.string().max(10).optional()).catch(undefined),
  entite: z
    .preprocess(vide, z.enum(["courtage", "fiduciaire", "informatique"]).optional())
    .catch(undefined),
  equipe: z.preprocess(vide, z.uuid().optional()).catch(undefined),
});

export type FiltresCockpit = {
  periode: Periode;
  entite?: EntiteCode;
  equipe?: string;
};

/** Par défaut : le mois en cours ; une période invalide ou hors 2000-2100 revient au défaut. */
export function lireFiltresCockpit(
  recherche: URLSearchParams | Record<string, string | string[] | undefined>,
  aujourdhui: Date,
): FiltresCockpit {
  const brut =
    recherche instanceof URLSearchParams
      ? Object.fromEntries(recherche)
      : Object.fromEntries(
          Object.entries(recherche).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  const f = schemaFiltres.parse(brut);
  const courante = periodeDe(RECURRENCE[f.type], aujourdhui);
  const annee = Number(f.p?.slice(0, 4));
  const code = f.p && MOTIFS[f.type].test(f.p) && annee >= 2000 && annee <= 2100 ? f.p : courante;
  return {
    periode: periode(f.type, code),
    ...(f.entite ? { entite: f.entite } : {}),
    ...(f.equipe ? { equipe: f.equipe } : {}),
  };
}

export function parametresCockpit(
  f: FiltresCockpit,
  remplacer: Partial<{ type: TypePeriode; p: string; entite: string; equipe: string }> = {},
): Record<string, string> {
  const v: Record<string, string | undefined> = {
    type: f.periode.type,
    p: f.periode.code,
    entite: f.entite,
    equipe: f.equipe,
    ...remplacer,
  };
  return Object.fromEntries(
    Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

// ---------------------------------------------------------------------------
// Indicateurs

export const CODES_INDICATEURS = [
  "taches_ouvertes",
  "taches_en_retard",
  "taches_attente_client",
  "taches_terminees",
  "processus_en_retard",
  "echeances_30_jours",
  "echeances_depassees",
  "semaines_a_valider",
  "semaines_a_valider_7_jours",
  "capacite_minutes",
  "clients_valides",
  "clients_autres",
  "interne_valides",
  "interne_autres",
  "personnes",
  "mandats_actifs",
  "mandats_a_completer",
  "mandats_sans_budget",
  "mandats_sans_responsable",
  "mandats_avertissement",
  "mandats_depassement",
  "depassements_tache_ouverte",
  "collaborateurs_sans_contrat",
  "collaborateurs_sans_cout",
  "mois_non_verrouilles",
  "honoraires",
  "valeur_temps",
  "cout_interne",
  "minutes_mandats_validees",
  "minutes_sans_tarif",
  // FMS lot 5, étape 5.5 (`app_indicateurs_cockpit_lot5`), état du jour.
  "controles_en_attente",
  "anomalies_ouvertes",
  "demandes_en_retard",
  "pipeline_pondere",
  "offres_attente",
  "offres_attente_montant",
  "offres_a_relancer",
] as const;
export type CodeIndicateur = (typeof CODES_INDICATEURS)[number];
/** Ce que la base a renvoyé : un code absent n'est pas autorisé à l'appelant. */
export type Totaux = Partial<Record<CodeIndicateur, number>>;

export function lireTotaux(lignes: readonly { code: string; valeur: unknown }[]): Totaux {
  const connus = new Set<string>(CODES_INDICATEURS);
  const t: Totaux = {};
  for (const l of lignes) {
    if (connus.has(l.code)) t[l.code as CodeIndicateur] = Number(String(l.valeur));
  }
  return t;
}

/** Période close : elle finit avant le mois en cours ; seules les heures validées comptent (§ 3.5). */
export function periodeClose(p: Periode, aujourdhui: Date): boolean {
  return p.au < bornesMois(aujourdhui).du;
}

const rapport = (a: number | undefined, b: number | undefined) =>
  a === undefined || b === undefined || b <= 0 ? null : a / b;

export type Derives = {
  /** Heures saisies retenues (validées seules si la période est close), en minutes. */
  saisies: number | null;
  occupation: number | null;
  productif: number | null;
  marge: number | null;
  margePourcent: number | null;
  realisation: number | null;
};

export function derives(t: Totaux, close: boolean): Derives {
  const clients = (t.clients_valides ?? 0) + (close ? 0 : (t.clients_autres ?? 0));
  const interne = (t.interne_valides ?? 0) + (close ? 0 : (t.interne_autres ?? 0));
  const avecCapacite = t.capacite_minutes !== undefined;
  const marge =
    t.honoraires === undefined || t.cout_interne === undefined
      ? null
      : Math.round((t.honoraires - t.cout_interne) * 100) / 100;
  return {
    saisies: avecCapacite ? clients + interne : null,
    occupation: avecCapacite ? rapport(clients + interne, t.capacite_minutes) : null,
    productif: avecCapacite ? rapport(clients, t.capacite_minutes) : null,
    marge,
    margePourcent: marge === null ? null : rapport(marge, t.honoraires),
    realisation: rapport(t.honoraires, t.valeur_temps),
  };
}

/** Écart relatif à l'année précédente ; null sans base de comparaison. */
export function ecart(actuel: number | null, precedent: number | null): number | null {
  if (actuel === null || precedent === null || precedent === 0) return null;
  return (actuel - precedent) / Math.abs(precedent);
}

/** « +12 % », « −3 % », « = » ; écart en points pour les taux. */
export function libelleEcart(
  actuel: number | null,
  precedent: number | null,
  format: FormatIndicateur,
): string | null {
  if (actuel === null || precedent === null) return null;
  if (format === "pourcent") {
    const points = Math.round((actuel - precedent) * 100);
    return points === 0 ? "=" : `${points > 0 ? "+" : "−"}${Math.abs(points)} pt`;
  }
  const e = ecart(actuel, precedent);
  if (e === null) return null;
  const p = Math.round(e * 100);
  return p === 0 ? "=" : `${p > 0 ? "+" : "−"}${Math.abs(p)} %`;
}

export type FormatIndicateur = "nombre" | "heures" | "chf" | "pourcent";

const CHF = new Intl.NumberFormat("fr-CH", {
  style: "currency",
  currency: "CHF",
  maximumFractionDigits: 0,
});
const NOMBRE = new Intl.NumberFormat("fr-CH", { maximumFractionDigits: 0 });

export function formaterIndicateur(v: number | null, format: FormatIndicateur): string {
  if (v === null) return "—";
  switch (format) {
    case "chf":
      return CHF.format(v);
    case "heures":
      return `${NOMBRE.format(Math.round(v / 60))} h`;
    case "pourcent":
      return `${Math.round(v * 100)} %`;
    default:
      return NOMBRE.format(v);
  }
}

// ---------------------------------------------------------------------------
// Tuiles (§ 6) : chaque chiffre ouvre la liste qui le compose (principe 2).

export type GroupeTuile =
  "finances" | "operations" | "qualite" | "commercial" | "capacite" | "portefeuille";

export const LIBELLES_GROUPES: Readonly<Record<GroupeTuile, string>> = {
  finances: "Finances",
  operations: "Opérations",
  qualite: "Qualité",
  commercial: "Commercial",
  capacite: "Capacité",
  portefeuille: "Portefeuille",
};

export type ContexteTuile = {
  totaux: Totaux;
  derives: Derives;
  /** Comptes calculés hors de la base (grille de capacité). */
  enSurcharge: number;
  sousOccupees: number;
};

export type Tuile = {
  groupe: GroupeTuile;
  cle: string;
  libelle: string;
  format: FormatIndicateur;
  /** Indicateur de période, comparé à l'année précédente ; sinon l'état du jour. */
  periode: boolean;
  valeur: (c: ContexteTuile) => number | null | undefined;
  /** Sans lien (undefined) quand la liste n'est pas ouverte à la portée affichée. */
  lien?: (f: FiltresCockpit, equipe: boolean) => string | undefined;
  aide?: string;
};

const url = (chemin: string, p: Record<string, string | undefined>) => {
  const q = new URLSearchParams(
    Object.entries(p).filter((e): e is [string, string] => typeof e[1] === "string"),
  ).toString();
  return q ? `${chemin}?${q}` : chemin;
};
const anneeDe = (f: FiltresCockpit) => String(f.periode.au.getUTCFullYear());
const taches = (extra: Record<string, string>) => (f: FiltresCockpit, equipe: boolean) =>
  url("/taches", {
    vue: "liste",
    portee: equipe ? "equipe" : "toutes",
    entite: f.entite,
    ...extra,
  });
const capacite = (f: FiltresCockpit) =>
  url("/collaborateurs/capacite", { entite: f.entite, equipe: f.equipe });

export const TUILES: readonly Tuile[] = [
  {
    groupe: "finances",
    cle: "honoraires",
    libelle: "Honoraires facturés",
    format: "chf",
    periode: true,
    valeur: (c) => c.totaux.honoraires,
    lien: (f) => url("/finances/honoraires", { annee: anneeDe(f), entite: f.entite }),
  },
  {
    groupe: "finances",
    cle: "valeur_temps",
    libelle: "Valeur du temps",
    format: "chf",
    periode: true,
    valeur: (c) => c.totaux.valeur_temps,
    lien: (f) => url("/finances/rentabilite", { annee: anneeDe(f), entite: f.entite }),
    aide: "Heures validées sur les mandats, au tarif du budget ou de la prestation.",
  },
  {
    groupe: "finances",
    cle: "cout_interne",
    libelle: "Coût interne",
    format: "chf",
    periode: true,
    valeur: (c) => c.totaux.cout_interne,
  },
  {
    groupe: "finances",
    cle: "marge",
    libelle: "Marge",
    format: "chf",
    periode: true,
    valeur: (c) => (c.totaux.honoraires === undefined ? undefined : c.derives.marge),
  },
  {
    groupe: "finances",
    cle: "realisation",
    libelle: "Taux de réalisation",
    format: "pourcent",
    periode: true,
    valeur: (c) => (c.totaux.honoraires === undefined ? undefined : c.derives.realisation),
    aide: "Honoraires facturés ÷ valeur du temps.",
  },
  {
    groupe: "finances",
    cle: "mandats_depassement",
    libelle: "Mandats en dépassement",
    format: "nombre",
    periode: true,
    valeur: (c) => c.totaux.mandats_depassement,
    lien: (f) =>
      url("/finances/rentabilite", { annee: anneeDe(f), entite: f.entite, depassement: "1" }),
    aide: "Budget de l'année de la période.",
  },
  {
    groupe: "finances",
    cle: "mandats_avertissement",
    libelle: "Mandats en avertissement",
    format: "nombre",
    periode: true,
    valeur: (c) => c.totaux.mandats_avertissement,
    lien: (f) =>
      url("/finances/rentabilite", { annee: anneeDe(f), entite: f.entite, depassement: "1" }),
  },
  {
    groupe: "operations",
    cle: "taches_en_retard",
    libelle: "Tâches en retard",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.taches_en_retard,
    lien: taches({ retard: "1" }),
  },
  {
    groupe: "operations",
    cle: "taches_ouvertes",
    libelle: "Tâches ouvertes",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.taches_ouvertes,
    lien: taches({}),
  },
  {
    groupe: "operations",
    cle: "taches_attente_client",
    libelle: "En attente du client",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.taches_attente_client,
    lien: taches({ statut: "attente_client" }),
  },
  {
    groupe: "operations",
    cle: "taches_terminees",
    libelle: "Tâches terminées",
    format: "nombre",
    periode: true,
    valeur: (c) => c.totaux.taches_terminees,
  },
  {
    groupe: "operations",
    cle: "processus_en_retard",
    libelle: "Processus en retard",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.processus_en_retard,
    lien: () => url("/processus", { retard: "1" }),
  },
  {
    groupe: "operations",
    cle: "echeances_30_jours",
    libelle: "Échéances à 30 jours",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.echeances_30_jours,
    lien: (f) => url("/echeances", { vue: "liste", entite: f.entite }),
  },
  {
    groupe: "operations",
    cle: "echeances_depassees",
    libelle: "Échéances dépassées",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.echeances_depassees,
    lien: (f) => url("/echeances", { vue: "liste", entite: f.entite }),
  },
  {
    groupe: "operations",
    cle: "semaines_a_valider",
    libelle: "Semaines à valider",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.semaines_a_valider,
    lien: () => "/temps/validation",
  },
  {
    groupe: "operations",
    cle: "demandes_en_retard",
    libelle: "Demandes en retard",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.demandes_en_retard,
    lien: (_f, equipe) => (equipe ? undefined : url("/demandes", { vue: "toutes", retard: "1" })),
    aide: "Demandes clients sans réponse à leur échéance.",
  },
  {
    groupe: "qualite",
    cle: "controles_en_attente",
    libelle: "Contrôles en attente",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.controles_en_attente,
    lien: (_f, equipe) => (equipe ? undefined : "/qualite"),
    aide: "Tâches « contrôle requis » dont le contrôle est demandé.",
  },
  {
    groupe: "qualite",
    cle: "anomalies_ouvertes",
    libelle: "Anomalies ouvertes",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.anomalies_ouvertes,
    lien: () => "/qualite",
  },
  {
    groupe: "commercial",
    cle: "pipeline_pondere",
    libelle: "Pipeline pondéré",
    format: "chf",
    periode: false,
    valeur: (c) => c.totaux.pipeline_pondere,
    lien: (f) => url("/pipeline", { entite: f.entite }),
    aide: "Montant estimé des opportunités ouvertes × probabilité de l'étape.",
  },
  {
    groupe: "commercial",
    cle: "offres_attente",
    libelle: "Offres en attente de réponse",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.offres_attente,
    lien: (f) => url("/offres", { vue: "toutes", etat: "envoyees", entite: f.entite }),
  },
  {
    groupe: "commercial",
    cle: "offres_attente_montant",
    libelle: "Montant des offres en attente",
    format: "chf",
    periode: false,
    valeur: (c) => c.totaux.offres_attente_montant,
    lien: (f) => url("/offres", { vue: "toutes", etat: "envoyees", entite: f.entite }),
  },
  {
    groupe: "capacite",
    cle: "occupation",
    libelle: "Taux d'occupation",
    format: "pourcent",
    periode: true,
    valeur: (c) => (c.totaux.capacite_minutes === undefined ? undefined : c.derives.occupation),
    lien: capacite,
    aide: "Heures saisies ÷ capacité.",
  },
  {
    groupe: "capacite",
    cle: "productif",
    libelle: "Taux productif",
    format: "pourcent",
    periode: true,
    valeur: (c) => (c.totaux.capacite_minutes === undefined ? undefined : c.derives.productif),
    lien: capacite,
    aide: "Heures sur des clients ÷ capacité.",
  },
  {
    groupe: "capacite",
    cle: "capacite",
    libelle: "Capacité",
    format: "heures",
    periode: true,
    valeur: (c) => c.totaux.capacite_minutes,
    lien: capacite,
  },
  {
    groupe: "capacite",
    cle: "saisies",
    libelle: "Heures saisies",
    format: "heures",
    periode: true,
    valeur: (c) => (c.totaux.capacite_minutes === undefined ? undefined : c.derives.saisies),
    lien: capacite,
  },
  {
    groupe: "capacite",
    cle: "en_surcharge",
    libelle: "En surcharge (4 semaines)",
    format: "nombre",
    periode: false,
    valeur: (c) => (c.totaux.capacite_minutes === undefined ? undefined : c.enSurcharge),
    lien: capacite,
    aide: "Personnes dont la charge prévue d'une des 4 semaines à venir dépasse le seuil.",
  },
  {
    groupe: "capacite",
    cle: "sous_occupees",
    libelle: "Sous-occupées (mois clos)",
    format: "nombre",
    periode: false,
    valeur: (c) => (c.totaux.capacite_minutes === undefined ? undefined : c.sousOccupees),
    lien: capacite,
  },
  {
    groupe: "portefeuille",
    cle: "mandats_actifs",
    libelle: "Mandats actifs",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.mandats_actifs,
    lien: () => url("/mandats", { vue: "tous", statut: "actif" }),
  },
  {
    groupe: "portefeuille",
    cle: "mandats_a_completer",
    libelle: "Mandats à compléter",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.mandats_a_completer,
    lien: () => url("/mandats", { vue: "tous", incomplets: "1" }),
  },
  {
    groupe: "portefeuille",
    cle: "mandats_sans_budget",
    libelle: "Mandats sans budget",
    format: "nombre",
    periode: false,
    valeur: (c) => c.totaux.mandats_sans_budget,
    lien: (f) => url("/finances/budgets", { annee: anneeDe(f), entite: f.entite }),
    aide: "Mandats en cours sans budget pour l'année de la période.",
  },
];

/** Ce qui attend une décision de la direction (§ 6) : seuls les comptes non nuls s'affichent. */
export type Action = { cle: CodeIndicateur; libelle: (n: number) => string; lien: string };

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

export const ACTIONS: readonly Action[] = [
  {
    cle: "semaines_a_valider_7_jours",
    libelle: (n) =>
      `${pluriel(n, "semaine soumise attend", "semaines soumises attendent")} une validation depuis plus de 7 jours`,
    lien: "/temps/validation",
  },
  {
    cle: "mois_non_verrouilles",
    libelle: (n) =>
      `${pluriel(n, "mois passé n'est pas verrouillé", "mois passés ne sont pas verrouillés")}`,
    lien: "/temps/mois",
  },
  {
    cle: "mandats_sans_responsable",
    libelle: (n) =>
      `${pluriel(n, "mandat en cours n'a", "mandats en cours n'ont")} pas de responsable`,
    lien: "/mandats?vue=tous",
  },
  {
    cle: "mandats_a_completer",
    libelle: (n) => `${pluriel(n, "mandat est à compléter", "mandats sont à compléter")}`,
    lien: "/mandats?vue=tous&incomplets=1",
  },
  {
    cle: "depassements_tache_ouverte",
    libelle: (n) =>
      `${pluriel(n, "mandat en dépassement a", "mandats en dépassement ont")} encore une tâche ouverte`,
    lien: "/finances/rentabilite?depassement=1",
  },
  {
    cle: "offres_a_relancer",
    libelle: (n) =>
      `${pluriel(n, "offre envoyée attend", "offres envoyées attendent")} une relance`,
    lien: "/offres?vue=toutes&etat=a_relancer",
  },
  {
    cle: "collaborateurs_sans_contrat",
    libelle: (n) =>
      `${pluriel(n, "collaborateur actif n'a", "collaborateurs actifs n'ont")} pas de contrat`,
    lien: "/collaborateurs",
  },
  {
    cle: "collaborateurs_sans_cout",
    libelle: (n) =>
      `${pluriel(n, "collaborateur actif n'a", "collaborateurs actifs n'ont")} pas de coût horaire`,
    lien: "/collaborateurs",
  },
];
