import { z } from "zod";
import type {
  LancementProcessus,
  RealisePar,
  RecurrenceProcessus,
  RoleMembreMandat,
  StatutProcessus,
} from "@/generated/prisma/enums";
import { ajouterJoursOuvrables } from "@/lib/taches/regles";

/**
 * Processus (FMS lot 2, étape 2.3) : périodes, plan de lancement d'un modèle
 * sur un mandat, déroulé prévisionnel. Fonctions pures, testées dans
 * tests/unit/processus.test.ts.
 */

export const RECURRENCES = [
  "aucune",
  "mensuelle",
  "trimestrielle",
  "semestrielle",
  "annuelle",
] as const satisfies readonly RecurrenceProcessus[];
export const LIBELLES_RECURRENCE: Readonly<Record<RecurrenceProcessus, string>> = {
  aucune: "Ponctuel",
  mensuelle: "Mensuel",
  trimestrielle: "Trimestriel",
  semestrielle: "Semestriel",
  annuelle: "Annuel",
};
export const LANCEMENTS = [
  "manuel",
  "debut_periode",
  "fin_periode",
] as const satisfies readonly LancementProcessus[];
export const LIBELLES_LANCEMENT: Readonly<Record<LancementProcessus, string>> = {
  manuel: "À la main",
  debut_periode: "Automatique, au début de chaque période",
  fin_periode: "Automatique, après la fin de chaque période",
};

export const LIBELLES_STATUT_PROCESSUS: Readonly<Record<StatutProcessus, string>> = {
  en_cours: "En cours",
  termine: "Terminé",
  annule: "Annulé",
};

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

const FORMES: Readonly<Record<RecurrenceProcessus, RegExp>> = {
  aucune: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  mensuelle: /^\d{4}-(0[1-9]|1[0-2])$/,
  trimestrielle: /^\d{4}-T[1-4]$/,
  semestrielle: /^\d{4}-S[12]$/,
  annuelle: /^\d{4}$/,
};

export function periodeValide(recurrence: RecurrenceProcessus, periode: string): boolean {
  return FORMES[recurrence].test(periode);
}

/** Période qui contient `date` : « 2026-12 », « 2026-T4 », « 2026-S2 », « 2026 », « 2026-12-18 ». */
export function periodeDe(recurrence: RecurrenceProcessus, date: Date): string {
  const a = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  switch (recurrence) {
    case "mensuelle":
      return `${a}-${String(m).padStart(2, "0")}`;
    case "trimestrielle":
      return `${a}-T${Math.ceil(m / 3)}`;
    case "semestrielle":
      return `${a}-S${m <= 6 ? 1 : 2}`;
    case "annuelle":
      return String(a);
    case "aucune":
      return date.toISOString().slice(0, 10);
  }
}

/** Période décalée de `delta` (mois, trimestres, semestres, années ; jours pour « ponctuel »). */
export function periodeDecalee(
  recurrence: RecurrenceProcessus,
  periode: string,
  delta: number,
): string {
  const a = Number(periode.slice(0, 4));
  switch (recurrence) {
    case "mensuelle": {
      const d = new Date(Date.UTC(a, Number(periode.slice(5, 7)) - 1 + delta, 1));
      return periodeDe("mensuelle", d);
    }
    case "trimestrielle": {
      const index = a * 4 + Number(periode.slice(6)) - 1 + delta;
      return `${Math.floor(index / 4)}-T${(index % 4) + 1}`;
    }
    case "semestrielle": {
      const index = a * 2 + Number(periode.slice(6)) - 1 + delta;
      return `${Math.floor(index / 2)}-S${(index % 2) + 1}`;
    }
    case "annuelle":
      return String(a + delta);
    case "aucune": {
      const d = new Date(`${periode}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + delta);
      return periodeDe("aucune", d);
    }
  }
}

/** Premier jour de la période et premier jour de la suivante (minuit UTC). */
export function bornesPeriode(periode: string): { du: Date; au: Date } {
  const a = Number(periode.slice(0, 4));
  let m: RegExpExecArray | null;
  if ((m = /^\d{4}-(\d{2})-(\d{2})$/.exec(periode))) {
    const du = new Date(Date.UTC(a, Number(m[1]) - 1, Number(m[2])));
    return { du, au: new Date(du.getTime() + 86_400_000) };
  }
  if ((m = /^\d{4}-(\d{2})$/.exec(periode))) {
    const mois = Number(m[1]) - 1;
    return { du: new Date(Date.UTC(a, mois, 1)), au: new Date(Date.UTC(a, mois + 1, 1)) };
  }
  if ((m = /^\d{4}-T([1-4])$/.exec(periode))) {
    const mois = (Number(m[1]) - 1) * 3;
    return { du: new Date(Date.UTC(a, mois, 1)), au: new Date(Date.UTC(a, mois + 3, 1)) };
  }
  if ((m = /^\d{4}-S([12])$/.exec(periode))) {
    const mois = (Number(m[1]) - 1) * 6;
    return { du: new Date(Date.UTC(a, mois, 1)), au: new Date(Date.UTC(a, mois + 6, 1)) };
  }
  return { du: new Date(Date.UTC(a, 0, 1)), au: new Date(Date.UTC(a + 1, 0, 1)) };
}

/** Jours pendant lesquels le cron rattrape un lancement manqué (cron arrêté, modèle activé). */
export const FENETRE_LANCEMENT_JOURS = 31;

/**
 * Période que le cron lance aujourd'hui pour un modèle automatique : la
 * période en cours (« début de période ») ou celle qui vient de se terminer
 * (« après la fin »), seulement pendant les 31 premiers jours de la période en
 * cours : un modèle passé en automatique ne crée pas d'arriéré. Null pour un
 * modèle manuel ou ponctuel, ou hors de cette fenêtre.
 */
export function periodeALancer(
  lancement: LancementProcessus,
  recurrence: RecurrenceProcessus,
  aujourdhui: Date,
): string | null {
  if (lancement === "manuel" || recurrence === "aucune") return null;
  const courante = periodeDe(recurrence, aujourdhui);
  const ecoules = (aujourdhui.getTime() - bornesPeriode(courante).du.getTime()) / 86_400_000;
  if (ecoules >= FENETRE_LANCEMENT_JOURS) return null;
  return lancement === "debut_periode" ? courante : periodeDecalee(recurrence, courante, -1);
}

/** Périodes proposées au lancement : la précédente, la courante, la suivante. */
export function periodesProposees(recurrence: RecurrenceProcessus, aujourdhui: Date): string[] {
  const courante = periodeDe(recurrence, aujourdhui);
  if (recurrence === "aucune") {
    return [courante];
  }
  return [-1, 0, 1].map((d) => periodeDecalee(recurrence, courante, d));
}

/** « décembre 2026 », « 4e trimestre 2026 », « 2e semestre 2026 », « 2026 », « 18.12.2026 ». */
export function libellePeriode(periode: string): string {
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periode))) return `${m[3]}.${m[2]}.${m[1]}`;
  if ((m = /^(\d{4})-(\d{2})$/.exec(periode))) return `${MOIS[Number(m[2]) - 1]} ${m[1]}`;
  if ((m = /^(\d{4})-T([1-4])$/.exec(periode)))
    return `${m[2] === "1" ? "1er" : `${m[2]}e`} trimestre ${m[1]}`;
  if ((m = /^(\d{4})-S([12])$/.exec(periode)))
    return `${m[2] === "1" ? "1er" : "2e"} semestre ${m[1]}`;
  return periode;
}

// ---------------------------------------------------------------------------
// Plan de lancement

export type EtapeModele = {
  id: string;
  ordre: number;
  titre: string;
  description: string | null;
  role: RoleMembreMandat | null;
  delaiJours: number;
  dureePrevueMinutes: number | null;
  prestationId: string | null;
  dependDe: readonly string[];
};

export type MandatPourLancement = {
  prestations: readonly { prestationId: string; realisePar: RealisePar }[];
  membres: readonly { utilisateurId: string; role: RoleMembreMandat }[];
};

export type TachePrevue = {
  etapeId: string;
  ordre: number;
  titre: string;
  description: string | null;
  responsableId: string;
  /** Le rôle demandé n'existe pas dans l'équipe : la tâche va au responsable (ou au lanceur). */
  responsableDeRepli: boolean;
  dependDe: string[];
  delaiJours: number;
  /** Échéance des étapes sans dépendance ; les autres la reçoivent au déblocage. */
  echeance: Date | null;
  dureePrevueMinutes: number | null;
};

export type EtapeIgnoree = { etapeId: string; titre: string };

/**
 * Tâches qu'un modèle crée sur un mandat. Une étape liée à une prestation que
 * le mandat n'a pas « réalisée par nous » est ignorée ; ses suivantes
 * dépendent alors de ce dont elle dépendait. Le responsable est le membre de
 * l'équipe qui a le rôle de l'étape, sinon le responsable du mandat, sinon
 * celui qui lance.
 */
export function planifierLancement(
  etapes: readonly EtapeModele[],
  mandat: MandatPourLancement,
  lanceurId: string,
  aujourdhui: Date,
): { taches: TachePrevue[]; ignorees: EtapeIgnoree[] } {
  const realiseesParNous = new Set(
    mandat.prestations.filter((p) => p.realisePar === "nous").map((p) => p.prestationId),
  );
  const parId = new Map(etapes.map((e) => [e.id, e]));
  const gardee = (e: EtapeModele) => !e.prestationId || realiseesParNous.has(e.prestationId);

  const memo = new Map<string, string[]>();
  const prealables = (id: string, chemin: Set<string> = new Set()): string[] => {
    const deja = memo.get(id);
    if (deja) return deja;
    if (chemin.has(id)) return []; // boucle : refusée en base, ignorée ici
    chemin.add(id);
    const e = parId.get(id);
    const resultat = e
      ? [
          ...new Set(
            e.dependDe.flatMap((d) => {
              const dep = parId.get(d);
              if (!dep) return [];
              return gardee(dep) ? [d] : prealables(d, chemin);
            }),
          ),
        ]
      : [];
    memo.set(id, resultat);
    return resultat;
  };

  const membre = (role: RoleMembreMandat) =>
    mandat.membres.find((m) => m.role === role)?.utilisateurId;
  const responsableMandat = membre("responsable");

  const triees = [...etapes].sort((a, b) => a.ordre - b.ordre);
  const taches: TachePrevue[] = [];
  const ignorees: EtapeIgnoree[] = [];
  for (const e of triees) {
    if (!gardee(e)) {
      ignorees.push({ etapeId: e.id, titre: e.titre });
      continue;
    }
    const parRole = e.role ? membre(e.role) : undefined;
    const responsableId = parRole ?? responsableMandat ?? lanceurId;
    const dependDe = prealables(e.id);
    taches.push({
      etapeId: e.id,
      ordre: e.ordre,
      titre: e.titre,
      description: e.description,
      responsableId,
      responsableDeRepli: e.role !== null && e.role !== "responsable" && !parRole,
      dependDe,
      delaiJours: e.delaiJours,
      echeance: dependDe.length === 0 ? ajouterJoursOuvrables(aujourdhui, e.delaiJours) : null,
      dureePrevueMinutes: e.dureePrevueMinutes,
    });
  }
  return { taches, ignorees };
}

/**
 * Déroulé prévisionnel d'un modèle : jour ouvrable de fin au plus tôt de
 * chaque étape (plus long chemin des délais), toutes étapes gardées.
 */
export function deroule(etapes: readonly EtapeModele[]): Map<string, number> {
  const parId = new Map(etapes.map((e) => [e.id, e]));
  const fin = new Map<string, number>();
  const calculer = (id: string, chemin: Set<string>): number => {
    const connu = fin.get(id);
    if (connu !== undefined) return connu;
    const e = parId.get(id);
    if (!e || chemin.has(id)) return 0;
    chemin.add(id);
    const debut = Math.max(0, ...e.dependDe.map((d) => calculer(d, chemin)));
    chemin.delete(id);
    const valeur = debut + e.delaiJours;
    fin.set(id, valeur);
    return valeur;
  };
  for (const e of etapes) calculer(e.id, new Set());
  return fin;
}

// ---------------------------------------------------------------------------
// Saisies

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;
const ROLES = ["responsable", "gestionnaire", "collaborateur", "controleur"] as const;

export const schemaModele = z
  .object({
    modeleId: z.preprocess(vide, z.uuid().optional()),
    entite: z.enum(ENTITES),
    libelle: z.string().trim().min(1, "Libellé obligatoire").max(120, "Libellé : 120 caractères"),
    description: z.preprocess(vide, z.string().trim().max(2000).optional()),
    prestationId: z.preprocess(vide, z.uuid().optional()),
    recurrence: z.enum(RECURRENCES),
    lancement: z.enum(LANCEMENTS).default("manuel"),
    actif: z.preprocess((v) => v === "on" || v === "1" || v === true, z.boolean()),
  })
  .refine(
    (m) => m.lancement === "manuel" || (m.recurrence !== "aucune" && Boolean(m.prestationId)),
    {
      message:
        "Un lancement automatique demande un rythme périodique et une prestation liée : il vise les mandats qui ont cette prestation réalisée par nous.",
      path: ["lancement"],
    },
  );
export type SaisieModele = z.infer<typeof schemaModele>;

export const schemaEtape = z.object({
  modeleId: z.uuid(),
  etapeId: z.preprocess(vide, z.uuid().optional()),
  ordre: z.coerce.number().int().min(1, "Ordre : 1 au moins").max(999),
  titre: z.string().trim().min(1, "Titre obligatoire").max(200, "Titre : 200 caractères"),
  description: z.preprocess(vide, z.string().trim().max(2000).optional()),
  role: z.preprocess(vide, z.enum(ROLES).optional()),
  delaiJours: z.coerce
    .number("Délai en jours ouvrables")
    .int("Délai en jours entiers")
    .min(0)
    .max(365, "Délai : 365 jours au plus"),
  dureePrevue: z.preprocess(
    vide,
    z
      .string()
      .regex(/^\d{1,3}([.,]\d{1,2})?$/, "Durée en heures, au quart d'heure")
      .transform((v) => Math.round(Number(v.replace(",", ".")) * 60))
      .refine((m) => m > 0 && m % 15 === 0, "Durée au quart d'heure")
      .optional(),
  ),
  prestationId: z.preprocess(vide, z.uuid().optional()),
  /** FMS lot 5, étape 5.0 : la tâche générée demande un contrôle à quatre yeux. */
  controleRequis: z
    .preprocess((v) => v === "on" || v === "1" || v === true, z.boolean())
    .optional(),
  checklistId: z.preprocess(vide, z.uuid().optional()),
  /** Étapes dont celle-ci dépend (cases cochées). */
  dependDe: z.preprocess(
    (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
    z.array(z.uuid()),
  ),
});
export type SaisieEtape = z.infer<typeof schemaEtape>;

export const schemaLancement = z.object({
  mandatId: z.uuid(),
  modeleId: z.uuid("Choisissez un modèle"),
  periode: z.string().trim().min(4, "Choisissez une période").max(10),
});
export type SaisieLancement = z.infer<typeof schemaLancement>;
