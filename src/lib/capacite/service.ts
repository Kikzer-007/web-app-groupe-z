import "server-only";
import type { DbTransaction } from "@/lib/db";
import {
  ajouterJours,
  bornesMois,
  bornesSemaine,
  joursFeriesVaud,
  SEUILS_CHARGE,
  sommer,
  type SeuilsCharge,
  type SemaineCapacite,
  type SommesCapacite,
} from "@/lib/capacite/regles";

/**
 * Capacité (FMS lot 4, étape 4.0). `app_capacite` décide elle-même qui voit
 * qui (soi-même, responsable d'équipe, `capacite.consulter`) ; elle ne
 * renvoie jamais le type d'une absence.
 */

type LigneSql = {
  utilisateur_id: string;
  semaine: Date;
  capacite_minutes: bigint;
  feries_minutes: bigint;
  absences_minutes: bigint;
  clients_valides: bigint;
  clients_autres: bigint;
  interne_valides: bigint;
  interne_autres: bigint;
  prevues_minutes: bigint;
  taches_sans_prevision: bigint;
};

const date = (d: Date) => d.toISOString().slice(0, 10);

export async function chargerCapacite(
  tx: DbTransaction,
  utilisateurIds: readonly string[],
  du: Date,
  au: Date,
): Promise<SemaineCapacite[]> {
  if (utilisateurIds.length === 0) return [];
  const lignes = await tx.$queryRaw<LigneSql[]>`
    SELECT * FROM app_capacite(${[...utilisateurIds]}::text[], ${date(du)}::date, ${date(au)}::date)`;
  return lignes.map((l) => ({
    utilisateurId: l.utilisateur_id,
    semaine: l.semaine,
    capacite: Number(l.capacite_minutes),
    feries: Number(l.feries_minutes),
    absences: Number(l.absences_minutes),
    clientsValides: Number(l.clients_valides),
    clientsAutres: Number(l.clients_autres),
    interneValides: Number(l.interne_valides),
    interneAutres: Number(l.interne_autres),
    prevues: Number(l.prevues_minutes),
    tachesSansPrevision: Number(l.taches_sans_prevision),
  }));
}

export async function chargerSeuilsCharge(tx: DbTransaction): Promise<SeuilsCharge> {
  const lignes = await tx.seuilCharge.findMany();
  const de = (code: string, defaut: number) =>
    (lignes.find((l) => l.code === code)?.pourcent ?? defaut * 100) / 100;
  return {
    surcharge: de("surcharge", SEUILS_CHARGE.surcharge),
    sousOccupation: de("sous_occupation", SEUILS_CHARGE.sousOccupation),
    cibleProductif: de("cible_productif", SEUILS_CHARGE.cibleProductif),
  };
}

export type MaCapacite = {
  semaine: SommesCapacite & { du: Date; au: Date };
  mois: SommesCapacite & { du: Date; au: Date };
  seuils: SeuilsCharge;
  /** Absences et jours fériés des 30 prochains jours. */
  prochains: { du: Date; au: Date; libelle: string }[];
  /** Sans contrat : pas de capacité à montrer. */
  sansContrat: boolean;
};

/** Le module Cockpit est-il ouvert ? (Fermé : ni carte, ni capacité.) */
export async function cockpitOuvert(tx: DbTransaction): Promise<boolean> {
  const [l] = await tx.$queryRaw<
    { ouvert: boolean }[]
  >`SELECT app_module_ouvert('cockpit') AS ouvert`;
  return l?.ouvert === true;
}

/** Carte « Ma capacité » de l'accueil (§ 6) ; null si le module Cockpit est fermé. */
export async function chargerMaCapacite(
  tx: DbTransaction,
  utilisateurId: string,
  aujourdhui: Date,
): Promise<MaCapacite | null> {
  if (!(await cockpitOuvert(tx))) return null;
  const s = bornesSemaine(aujourdhui);
  const m = bornesMois(aujourdhui);
  const du = s.du < m.du ? s.du : m.du;
  const au = s.au > m.au ? s.au : m.au;
  const horizon = ajouterJours(aujourdhui, 30);
  const [jours, seuils, absences, feries, contrats] = await Promise.all([
    // Jour par jour : semaine et mois se recoupent sans se compter deux fois.
    chargerCapaciteJours(tx, utilisateurId, du, au),
    chargerSeuilsCharge(tx),
    tx.absence.findMany({
      where: { collaborateur: { utilisateurId }, au: { gte: aujourdhui }, du: { lte: horizon } },
      orderBy: { du: "asc" },
      select: { du: true, au: true },
    }),
    tx.jourFerie.findMany({
      where: { date: { gte: aujourdhui, lte: horizon } },
      orderBy: { date: "asc" },
      select: { date: true, libelle: true, canton: true },
    }),
    tx.collaborateurContrat.count({ where: { collaborateur: { utilisateurId } } }),
  ]);
  const dans = (b: { du: Date; au: Date }) =>
    sommer(jours.filter((j) => j.jour >= b.du && j.jour <= b.au));
  return {
    semaine: { ...dans(s), ...s },
    mois: { ...dans(m), ...m },
    seuils,
    prochains: [
      ...absences.map((a) => ({ du: a.du, au: a.au, libelle: "Absence" })),
      ...feries
        .filter((f) => f.canton === null || f.canton === "VD")
        .map((f) => ({ du: f.date, au: f.date, libelle: f.libelle })),
    ].sort((a, b) => a.du.getTime() - b.du.getTime()),
    sansContrat: contrats === 0,
  };
}

/** Une ligne par jour : `app_capacite` appelée sur des semaines d'un jour. */
async function chargerCapaciteJours(
  tx: DbTransaction,
  utilisateurId: string,
  du: Date,
  au: Date,
): Promise<(SommesCapacite & { jour: Date })[]> {
  const lignes = await tx.$queryRaw<(LigneSql & { jour: Date })[]>`
    SELECT j.jour::date AS jour, c.*
    FROM generate_series(${date(du)}::date, ${date(au)}::date, interval '1 day') AS j(jour)
    CROSS JOIN LATERAL app_capacite(ARRAY[${utilisateurId}]::text[], j.jour::date, j.jour::date) c`;
  return lignes.map((l) => ({
    jour: l.jour,
    capacite: Number(l.capacite_minutes),
    feries: Number(l.feries_minutes),
    absences: Number(l.absences_minutes),
    clientsValides: Number(l.clients_valides),
    clientsAutres: Number(l.clients_autres),
    interneValides: Number(l.interne_valides),
    interneAutres: Number(l.interne_autres),
    prevues: Number(l.prevues_minutes),
    tachesSansPrevision: Number(l.taches_sans_prevision),
  }));
}

// ---------------------------------------------------------------------------
// Jours fériés (§ 5.1, § 6 : Administration → Jours fériés).

export async function chargerJoursFeries(tx: DbTransaction, annee: number) {
  return tx.jourFerie.findMany({
    where: {
      date: {
        gte: new Date(Date.UTC(annee, 0, 1)),
        lte: new Date(Date.UTC(annee, 11, 31)),
      },
    },
    orderBy: [{ date: "asc" }, { canton: "asc" }],
    select: { id: true, date: true, libelle: true, canton: true },
  });
}

/** Ajoute les jours fériés vaudois d'une année ; ceux qui existent restent. */
export async function preremplirJoursFeries(tx: DbTransaction, annee: number): Promise<number> {
  const existants = await tx.jourFerie.findMany({
    where: {
      date: {
        gte: new Date(Date.UTC(annee, 0, 1)),
        lte: new Date(Date.UTC(annee, 11, 31)),
      },
    },
    select: { date: true, canton: true },
  });
  const cle = (d: Date, c: string | null) => `${d.toISOString().slice(0, 10)}|${c ?? ""}`;
  const deja = new Set(existants.map((e) => cle(e.date, e.canton)));
  const nouveaux = joursFeriesVaud(annee).filter((j) => !deja.has(cle(j.date, j.canton)));
  if (nouveaux.length > 0) await tx.jourFerie.createMany({ data: nouveaux });
  return nouveaux.length;
}

export function messageJourFerie(erreur: unknown): string {
  const code = (erreur as { code?: string } | null)?.code;
  if (code === "P2002") return "Ce jour férié existe déjà pour ce canton.";
  if (code === "P2003") return "Canton inconnu.";
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/row-level security|42501/i.test(texte) || code === "P2025") {
    return "Modification refusée.";
  }
  return "L'enregistrement a échoué.";
}
