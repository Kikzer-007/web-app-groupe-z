import { z } from "zod";
import type { StatutTemps } from "@/generated/prisma/enums";
import { lireDuree } from "@/lib/taches/regles";

/**
 * Saisie du temps (FMS lot 2, étape 2.5) : semaines ISO, lignes de la grille,
 * jours ouverts. Miroir des contrôles de la base (migration
 * 20261218190000_temps), testé dans tests/unit/temps.test.ts.
 */

export const LIBELLES_STATUT_TEMPS: Readonly<Record<StatutTemps, string>> = {
  brouillon: "Brouillon",
  soumis: "Soumis",
  valide: "Validé",
  refuse: "Refusé",
};

/** Jour au-delà duquel le mois précédent n'est plus ouvert à la saisie (L2-3). */
export const JOUR_LIMITE_MOIS_PRECEDENT = 5;

const JOUR_MS = 86_400_000;
const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** Lundi de la semaine d'une date (minuit UTC). */
export function lundi(date: Date): Date {
  return new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * JOUR_MS);
}

/** Semaine ISO d'une date : « 2026-W51 ». */
export function semaineIso(date: Date): string {
  // Le jeudi de la semaine donne l'année ISO.
  const jeudi = new Date(lundi(date).getTime() + 3 * JOUR_MS);
  const annee = jeudi.getUTCFullYear();
  const premierJeudi = lundi(new Date(Date.UTC(annee, 0, 4))).getTime() + 3 * JOUR_MS;
  const numero = 1 + Math.round((jeudi.getTime() - premierJeudi) / (7 * JOUR_MS));
  return `${annee}-W${String(numero).padStart(2, "0")}`;
}

/** Lundi d'une semaine ISO « 2026-W51 » ; null si la semaine n'existe pas. */
export function lundiDeSemaine(semaine: string): Date | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(semaine);
  if (!m) return null;
  const annee = Number(m[1]);
  const numero = Number(m[2]);
  const resultat = new Date(
    lundi(new Date(Date.UTC(annee, 0, 4))).getTime() + (numero - 1) * 7 * JOUR_MS,
  );
  return numero >= 1 && semaineIso(resultat) === semaine ? resultat : null;
}

export function semaineDecalee(semaine: string, delta: number): string {
  const l = lundiDeSemaine(semaine);
  return l ? semaineIso(new Date(l.getTime() + delta * 7 * JOUR_MS)) : semaine;
}

export function joursDeSemaine(semaine: string): Date[] {
  const l = lundiDeSemaine(semaine)!;
  return Array.from({ length: 7 }, (_, i) => new Date(l.getTime() + i * JOUR_MS));
}

export const cleJour = (date: Date) => date.toISOString().slice(0, 10);

/** « lun. 14.12 » */
export function libelleJour(date: Date): string {
  const j = JOURS[(date.getUTCDay() + 6) % 7]!;
  return `${j.slice(0, 3)}. ${String(date.getUTCDate()).padStart(2, "0")}.${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** « Semaine 51, du 14.12 au 20.12.2026 » */
export function libelleSemaine(semaine: string): string {
  const jours = joursDeSemaine(semaine);
  const f = (d: Date) =>
    `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return `Semaine ${Number(semaine.slice(6))}, du ${f(jours[0]!)} au ${f(jours[6]!)}.${jours[6]!.getUTCFullYear()}`;
}

/**
 * Jour ouvert à la saisie (miroir de `app_temps_jour_ouvert`) : au plus tard
 * le dimanche de la semaine en cours ; au plus tôt le 1er du mois en cours, ou
 * du mois précédent jusqu'au 5.
 */
export function jourOuvert(date: Date, aujourdhui: Date): boolean {
  const dimanche = new Date(lundi(aujourdhui).getTime() + 6 * JOUR_MS);
  const debut =
    aujourdhui.getUTCDate() <= JOUR_LIMITE_MOIS_PRECEDENT
      ? Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth() - 1, 1)
      : Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), 1);
  return date.getTime() <= dimanche.getTime() && date.getTime() >= debut;
}

/**
 * Mois (« 2026-11 ») dont la saisie est fermée : à partir du 6 du mois
 * suivant (L2-3). Miroir du contrôle de `periode_temps`.
 */
export function moisFerme(mois: string, aujourdhui: Date): boolean {
  const [a, m] = mois.split("-").map(Number) as [number, number];
  return aujourdhui.getTime() >= Date.UTC(a, m, JOUR_LIMITE_MOIS_PRECEDENT + 1);
}

// ---------------------------------------------------------------------------
// Lignes de la grille

/** Objet d'une ligne : client (mandat, tâche, prestation facultatifs) ou activité. */
export type LigneTemps = {
  clientId: string | null;
  mandatId: string | null;
  tacheId: string | null;
  prestationId: string | null;
  activiteId: string | null;
  facturable: boolean;
};

const ID = /^[0-9a-f-]{36}$/i;

/** Clé d'une ligne, sûre dans une URL et un nom de champ : « c.m.t.p.a.f ». */
export function cleLigne(l: LigneTemps): string {
  return [l.clientId, l.mandatId, l.tacheId, l.prestationId, l.activiteId]
    .map((v) => v ?? "-")
    .concat(l.facturable ? "1" : "0")
    .join(".");
}

/** Ligne lue depuis sa clé ; null si la clé est invalide ou incohérente. */
export function lireCleLigne(cle: string): LigneTemps | null {
  const parties = cle.split(".");
  if (parties.length !== 6) return null;
  const ids = parties.slice(0, 5).map((v) => (v === "-" ? null : v));
  if (ids.some((v) => v !== null && !ID.test(v))) return null;
  const [clientId, mandatId, tacheId, prestationId, activiteId] = ids as (string | null)[];
  const facturable = parties[5] === "1";
  if (parties[5] !== "0" && parties[5] !== "1") return null;
  // Client ou activité, pas les deux (le mandat ou la tâche donnent le client).
  const surClient = Boolean(clientId || mandatId || tacheId);
  if (surClient === Boolean(activiteId)) return null;
  if (activiteId && (facturable || prestationId)) return null;
  return {
    clientId: clientId ?? null,
    mandatId: mandatId ?? null,
    tacheId: tacheId ?? null,
    prestationId: prestationId ?? null,
    activiteId: activiteId ?? null,
    facturable,
  };
}

/** Durée d'une cellule : vide → 0 ; sinon heures au quart d'heure (« 1,5 », « 1:30 »). */
export function lireCellule(saisie: string): number | null {
  const v = saisie.trim();
  if (v === "" || v === "0") return 0;
  const minutes = lireDuree(v);
  return minutes !== null && minutes <= 1440 ? minutes : null;
}

/** 90 → « 1,5 » ; 0 → « » (cellule vide). */
export function celluleEnHeures(minutes: number): string {
  return minutes ? String(minutes / 60).replace(".", ",") : "";
}

/** 450 → « 7:30 » (totaux). */
export function heuresMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Saisies

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const schemaSemaine = z
  .string()
  .regex(/^\d{4}-W\d{2}$/)
  .refine((s) => lundiDeSemaine(s) !== null);

/** Temps saisi depuis la fiche d'une tâche. */
export const schemaTempsTache = z.object({
  tacheId: z.uuid(),
  date: z.iso.date("Date invalide"),
  duree: z.string().transform((v, ctx) => {
    const minutes = lireCellule(v);
    if (!minutes) {
      ctx.addIssue({ code: "custom", message: "Durée en heures, au quart d'heure (ex. 1,5)" });
      return z.NEVER;
    }
    return minutes;
  }),
  facturable: z.preprocess((v) => v === "on" || v === "1" || v === true, z.boolean()),
  commentaire: z.preprocess(
    vide,
    z.string().trim().max(1000, "Commentaire : 1000 caractères").optional(),
  ),
});
export type SaisieTempsTache = z.infer<typeof schemaTempsTache>;

export const schemaActivite = z.object({
  id: z.preprocess(vide, z.uuid().optional()),
  code: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,39}$/, "Code : minuscules, chiffres, _"),
  libelle: z.string().trim().min(2, "Libellé : 2 caractères au moins").max(120),
  ordre: z.coerce.number().int().min(0).max(999),
  actif: z.preprocess((v) => v === "on" || v === "1" || v === true, z.boolean()),
});

// ---------------------------------------------------------------------------
// Validation, mois, export (étape 2.6)

export function objetSaisie(s: {
  client: { nom: string; numeroGroupe: string } | null;
  mandat: { numero: string } | null;
  tache: { titre: string } | null;
  prestation: { libelle: string } | null;
  activite: { libelle: string } | null;
}): string {
  if (s.activite) return s.activite.libelle;
  return [
    s.client ? `${s.client.nom} (${s.client.numeroGroupe})` : "Client effacé",
    s.mandat?.numero,
    s.prestation?.libelle,
    s.tache ? `Tâche : ${s.tache.titre}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const schemaDecision = z
  .object({
    ids: z.array(z.uuid()).min(1, "Cochez au moins une saisie."),
    decision: z.enum(["valider", "refuser"]),
    motif: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().max(500, "Motif : 500 caractères au plus").optional(),
    ),
  })
  .refine((d) => d.decision === "valider" || Boolean(d.motif), {
    message: "Indiquez le motif du refus.",
    path: ["motif"],
  });
export type Decision = z.infer<typeof schemaDecision>;

export const schemaMois = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mois invalide");

export function bornesMois(mois: string) {
  const [a, m] = mois.split("-").map(Number) as [number, number];
  return { du: new Date(Date.UTC(a, m - 1, 1)), au: new Date(Date.UTC(a, m, 0)) };
}

export function moisDe(date: Date): string {
  return cleJour(date).slice(0, 7);
}

/** « novembre 2026 » */
export function libelleMois(mois: string): string {
  return new Intl.DateTimeFormat("fr-CH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(bornesMois(mois).du);
}

/** Les `nombre` derniers mois terminés et le mois en cours, du plus récent au plus ancien. */
export function moisRecents(aujourdhui: Date, nombre = 6): string[] {
  return Array.from({ length: nombre + 1 }, (_, i) =>
    moisDe(new Date(Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth() - i, 1))),
  );
}

export const schemaFiltresTemps = z.object({
  du: z.iso.date().optional().catch(undefined),
  au: z.iso.date().optional().catch(undefined),
  personne: z.uuid().optional().catch(undefined),
  statut: z.enum(["brouillon", "soumis", "valide", "refuse"]).optional().catch(undefined),
});
export type FiltresTemps = z.infer<typeof schemaFiltresTemps>;

export function lireFiltresTemps(source: URLSearchParams | Record<string, unknown>): FiltresTemps {
  const brut =
    source instanceof URLSearchParams
      ? Object.fromEntries(source)
      : Object.fromEntries(
          Object.entries(source).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
        );
  return schemaFiltresTemps.parse(
    Object.fromEntries(Object.entries(brut).filter(([, v]) => v !== "" && v !== undefined)),
  );
}
