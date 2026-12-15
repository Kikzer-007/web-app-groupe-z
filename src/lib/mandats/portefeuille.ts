import { z } from "zod";
import type { Prisma } from "@/lib/db";
import type { StatutMandat } from "@/generated/prisma/enums";
import {
  LIBELLES_MODE_FACTURATION,
  LIBELLES_REALISE_PAR,
  LIBELLES_STATUT_MANDAT,
  libelleExercice,
} from "./regles";

/**
 * Portefeuille des mandats (FMS lot 1, étape 1.5, écran 1) : filtres lus
 * dans l'URL, traduits en filtre Prisma. La base ne renvoie que les mandats
 * du périmètre « mandats » de l'appelant (RLS) ; les filtres ne font que
 * restreindre. Fonctions pures, testées dans tests/unit/portefeuille.test.ts.
 */

export const PAR_PAGE_MANDATS = 50;

/** Statuts « à surveiller » de la carte d'accueil. */
export const STATUTS_A_SURVEILLER: readonly StatutMandat[] = ["en_preparation", "en_resiliation"];

/**
 * Informations à compléter d'un mandat (plan § 8, point 5) : la reprise et la
 * création rapide les laissent vides. Un mandat terminé n'est jamais signalé.
 */
export type InfoACompleter = "facturation" | "tva" | "logiciels" | "assurances";
export const LIBELLES_A_COMPLETER: Readonly<Record<InfoACompleter, string>> = {
  facturation: "mode de facturation",
  tva: "TVA",
  logiciels: "logiciels",
  assurances: "assurances",
};
export type CompletudeMandat = {
  statut: StatutMandat;
  modeFacturation: string | null;
  tvaAssujetti: boolean | null;
  tvaMethode: string | null;
  tvaPeriodicite: string | null;
  logicielClient: string | null;
  logicielTenue: string | null;
  assurances: string;
};
export const SELECTION_COMPLETUDE = {
  statut: true,
  modeFacturation: true,
  tvaAssujetti: true,
  tvaMethode: true,
  tvaPeriodicite: true,
  logicielClient: true,
  logicielTenue: true,
  assurances: true,
} as const satisfies Record<keyof CompletudeMandat, true>;

export function aCompleter(m: CompletudeMandat): InfoACompleter[] {
  if (m.statut === "termine") {
    return [];
  }
  const manque: InfoACompleter[] = [];
  if (m.modeFacturation === null) {
    manque.push("facturation");
  }
  if (m.tvaAssujetti === null || (m.tvaAssujetti && (!m.tvaMethode || !m.tvaPeriodicite))) {
    manque.push("tva");
  }
  if (m.logicielClient === null && m.logicielTenue === null) {
    manque.push("logiciels");
  }
  if (m.assurances === "inconnu") {
    manque.push("assurances");
  }
  return manque;
}

/** Même règle en filtre Prisma (doit rester d'accord avec `aCompleter`). */
export const FILTRE_A_COMPLETER: Prisma.MandatWhereInput = {
  statut: { not: "termine" },
  OR: [
    { modeFacturation: null },
    { tvaAssujetti: null },
    { tvaAssujetti: true, OR: [{ tvaMethode: null }, { tvaPeriodicite: null }] },
    { logicielClient: null, logicielTenue: null },
    { assurances: "inconnu" },
  ],
};

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const id = z.preprocess(vide, z.uuid().optional().catch(undefined));

export const schemaFiltresPortefeuille = z.object({
  /** « mes » (responsable ou membre) par défaut ; « tous » : tout le périmètre. */
  vue: z.enum(["mes", "tous"]).catch("mes"),
  q: z.preprocess(vide, z.string().trim().max(100).optional().catch(undefined)),
  /** « en_cours » (défaut : tout sauf terminé), « tous », ou un statut. */
  statut: z
    .enum(["en_cours", "tous", "en_preparation", "actif", "suspendu", "en_resiliation", "termine"])
    .catch("en_cours"),
  responsable: id,
  membre: id,
  equipe: id,
  prestation: id,
  realisePar: z.preprocess(
    vide,
    z.enum(["nous", "client", "tiers", "non_concerne"]).optional().catch(undefined),
  ),
  canton: z.preprocess(
    vide,
    z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .catch(undefined),
  ),
  facturation: z.preprocess(
    vide,
    z.enum(["forfait", "temps_passe", "mixte"]).optional().catch(undefined),
  ),
  exercice: z.preprocess(vide, z.coerce.number().int().min(1).max(12).optional().catch(undefined)),
  /** « 1 » : seulement les mandats à compléter. */
  incomplets: z.preprocess(vide, z.literal("1").optional().catch(undefined)),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export type FiltresPortefeuille = z.infer<typeof schemaFiltresPortefeuille>;

export function lireFiltres(
  parametres: Record<string, string | string[] | undefined>,
): FiltresPortefeuille {
  return schemaFiltresPortefeuille.parse(
    Object.fromEntries(
      Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
}

/** Filtre Prisma du portefeuille pour `utilisateurId` (vue « mes mandats »). */
export function filtreMandats(
  f: FiltresPortefeuille,
  utilisateurId: string,
): Prisma.MandatWhereInput {
  const et: Prisma.MandatWhereInput[] = [];
  if (f.vue === "mes") {
    et.push({ membres: { some: { utilisateurId } } });
  }
  if (f.statut === "en_cours") {
    et.push({ statut: { not: "termine" } });
  } else if (f.statut !== "tous") {
    et.push({ statut: f.statut });
  }
  if (f.q) {
    const numero = /^m-?\d+$/i.test(f.q) ? `M-${f.q.replace(/\D/g, "").padStart(6, "0")}` : null;
    et.push({
      OR: [
        { client: { nom: { contains: f.q, mode: "insensitive" } } },
        { client: { numeroGroupe: { contains: f.q.toUpperCase() } } },
        ...(numero ? [{ numero }] : []),
      ],
    });
  }
  if (f.responsable) {
    et.push({ membres: { some: { utilisateurId: f.responsable, role: "responsable" } } });
  }
  if (f.membre) {
    et.push({ membres: { some: { utilisateurId: f.membre } } });
  }
  if (f.equipe) {
    et.push({ membres: { some: { utilisateur: { collaborateur: { equipeId: f.equipe } } } } });
  }
  if (f.prestation || f.realisePar) {
    et.push({
      prestations: {
        some: {
          ...(f.prestation ? { prestationId: f.prestation } : {}),
          ...(f.realisePar ? { realisePar: f.realisePar } : {}),
        },
      },
    });
  }
  if (f.canton) {
    et.push({ client: { canton: f.canton } });
  }
  if (f.facturation) {
    et.push({ modeFacturation: f.facturation });
  }
  if (f.exercice) {
    et.push({ exerciceMoisDebut: f.exercice });
  }
  if (f.incomplets) {
    et.push(FILTRE_A_COMPLETER);
  }
  return { AND: et };
}

/** Paramètres d'URL des filtres (pagination, export) ; valeurs par défaut omises. */
export function parametresFiltres(
  f: FiltresPortefeuille,
  remplacer: Partial<Record<keyof FiltresPortefeuille, string | number | undefined>> = {},
): URLSearchParams {
  const p = new URLSearchParams();
  const valeurs: Record<string, unknown> = { ...f, ...remplacer };
  const defauts: Record<string, unknown> = { vue: "mes", statut: "en_cours", page: 1 };
  for (const [cle, valeur] of Object.entries(valeurs)) {
    if (valeur !== undefined && valeur !== "" && valeurs[cle] !== defauts[cle]) {
      p.set(cle, String(valeur));
    }
  }
  return p;
}

export type LignePortefeuille = {
  numero: string;
  statut: StatutMandat;
  debut: Date | null;
  fin: Date | null;
  modeFacturation: keyof typeof LIBELLES_MODE_FACTURATION | null;
  exerciceMoisDebut: number;
  client: { numeroGroupe: string; nom: string; canton: string | null };
  membres: { role: string; utilisateur: { prenom: string; nom: string } }[];
  prestations: {
    realisePar: keyof typeof LIBELLES_REALISE_PAR;
    prestation: { libelle: string };
  }[];
};

const nom = (u: { prenom: string; nom: string }) => `${u.prenom} ${u.nom}`;

/** Lignes du CSV (en-tête compris). */
export function lignesCsvPortefeuille(
  mandats: readonly LignePortefeuille[],
  date: (d: Date) => string,
): string[][] {
  return [
    [
      "Numéro",
      "Client",
      "N° groupe",
      "Canton",
      "Statut",
      "Responsable",
      "Équipe",
      "Nous nous occupons de",
      "Autres prestations",
      "Facturation",
      "Exercice",
      "Début",
      "Fin",
    ],
    ...mandats.map((m) => [
      m.numero,
      m.client.nom,
      m.client.numeroGroupe,
      m.client.canton ?? "",
      LIBELLES_STATUT_MANDAT[m.statut],
      m.membres
        .filter((e) => e.role === "responsable")
        .map((e) => nom(e.utilisateur))
        .join(", "),
      m.membres
        .filter((e) => e.role !== "responsable")
        .map((e) => nom(e.utilisateur))
        .join(", "),
      m.prestations
        .filter((p) => p.realisePar === "nous")
        .map((p) => p.prestation.libelle)
        .join(", "),
      m.prestations
        .filter((p) => p.realisePar !== "nous")
        .map((p) => `${p.prestation.libelle} (${LIBELLES_REALISE_PAR[p.realisePar].toLowerCase()})`)
        .join(", "),
      m.modeFacturation ? LIBELLES_MODE_FACTURATION[m.modeFacturation] : "",
      libelleExercice(m.exerciceMoisDebut),
      m.debut ? date(m.debut) : "",
      m.fin ? date(m.fin) : "",
    ]),
  ];
}
