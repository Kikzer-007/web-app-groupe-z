import "server-only";
import type { DbTransaction } from "@/lib/db";
import {
  ajouterJours,
  bornesMois,
  moisPrecedent,
  SEMAINES_GRILLE,
  type FiltresGrille,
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

// ---------------------------------------------------------------------------
// Grille de capacité (étape 4.1 ; plan § 6). `app_capacite` ne renvoie que
// les personnes que l'utilisateur peut voir ; les autres sortent de la grille.

export type LigneGrille = {
  utilisateurId: string;
  nom: string;
  prenom: string;
  equipe: string | null;
  semaines: Map<string, SemaineCapacite>;
  /** Mois clos précédent : taux d'occupation (heures validées). */
  moisPrecedent: SommesCapacite;
};

export async function chargerGrille(
  tx: DbTransaction,
  filtres: FiltresGrille,
  aujourdhui: Date,
  plafond = 200,
): Promise<{ lignes: LigneGrille[]; seuils: SeuilsCharge }> {
  const fiches = await tx.collaborateur.findMany({
    where: {
      statut: { not: "sorti" },
      utilisateur: { actif: true },
      ...(filtres.equipe ? { equipeId: filtres.equipe } : {}),
      ...(filtres.entite ? { equipe: { entite: { code: filtres.entite } } } : {}),
    },
    orderBy: [{ utilisateur: { nom: "asc" } }, { utilisateur: { prenom: "asc" } }],
    select: {
      utilisateur: { select: { id: true, nom: true, prenom: true } },
      equipe: { select: { libelle: true } },
    },
    take: plafond,
  });
  const ids = fiches.map((f) => f.utilisateur.id);
  const fin = ajouterJours(filtres.debut, 7 * SEMAINES_GRILLE - 1);
  const precedent = moisPrecedent(aujourdhui);
  const [semaines, mois, seuils] = await Promise.all([
    chargerCapacite(tx, ids, filtres.debut, fin),
    chargerCapacite(tx, ids, precedent.du, precedent.au),
    chargerSeuilsCharge(tx),
  ]);
  const cle = (d: Date) => d.toISOString().slice(0, 10);
  const lignes = fiches.flatMap((f): LigneGrille[] => {
    const siennes = semaines.filter((s) => s.utilisateurId === f.utilisateur.id);
    if (siennes.length === 0) return [];
    return [
      {
        utilisateurId: f.utilisateur.id,
        nom: f.utilisateur.nom,
        prenom: f.utilisateur.prenom,
        equipe: f.equipe?.libelle ?? null,
        semaines: new Map(siennes.map((s) => [cle(s.semaine), s])),
        moisPrecedent: sommer(mois.filter((s) => s.utilisateurId === f.utilisateur.id)),
      },
    ];
  });
  return { lignes, seuils };
}

/**
 * Détail d'une case : les sommes et les tâches ouvertes de la semaine que le
 * lecteur peut ouvrir (règles des tâches inchangées : une tâche sans client
 * reste à son responsable et à son auteur). Le reste de la charge prévue est
 * donné en bloc, sans titre.
 */
export async function chargerDetailSemaine(
  tx: DbTransaction,
  utilisateurId: string,
  semaine: Date,
) {
  const au = ajouterJours(semaine, 6);
  const [lignes, taches] = await Promise.all([
    chargerCapacite(tx, [utilisateurId], semaine, au),
    tx.tache.findMany({
      where: {
        responsableId: utilisateurId,
        echeance: { gte: semaine, lte: au },
        statut: { in: ["a_faire", "en_cours", "en_attente", "attente_client"] },
      },
      orderBy: [{ echeance: "asc" }, { titre: "asc" }],
      select: { id: true, titre: true, echeance: true, dureePrevueMinutes: true },
    }),
  ]);
  const sommes = lignes[0];
  if (!sommes) return null;
  const listees = taches.reduce((t, x) => t + (x.dureePrevueMinutes ?? 0), 0);
  return { sommes, taches, nonListees: Math.max(0, sommes.prevues - listees) };
}

/**
 * Règle les seuils (en %). La base garde la sous-occupation sous la
 * surcharge à chaque écriture : on écrit d'abord celui qui ne croise pas.
 */
export async function enregistrerSeuilsCharge(
  tx: DbTransaction,
  s: { surcharge: number; sousOccupation: number; cibleProductif: number },
): Promise<void> {
  const ecrire = async (code: string, pourcent: number) => {
    const { count } = await tx.seuilCharge.updateMany({ where: { code }, data: { pourcent } });
    if (count === 0) throw new Error("introuvable");
  };
  const actuel = await chargerSeuilsCharge(tx);
  if (s.sousOccupation < Math.round(actuel.surcharge * 100)) {
    await ecrire("sous_occupation", s.sousOccupation);
    await ecrire("surcharge", s.surcharge);
  } else {
    await ecrire("surcharge", s.surcharge);
    await ecrire("sous_occupation", s.sousOccupation);
  }
  await ecrire("cible_productif", s.cibleProductif);
}

export function messageSeuilsCharge(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (texte.includes("La sous-occupation doit rester sous la surcharge.")) {
    return "La sous-occupation doit rester sous la surcharge.";
  }
  if (/row-level security|42501|introuvable/i.test(texte)) {
    return "Modification refusée : seule la direction règle les seuils.";
  }
  return "L'enregistrement a échoué.";
}

/** Grille ouverte : `capacite.consulter`, ou responsable d'une équipe active (L0-5, L4-3). */
export async function peutVoirGrille(
  tx: DbTransaction,
  utilisateurId: string,
  permissions: readonly string[],
): Promise<boolean> {
  if (!(await cockpitOuvert(tx))) return false;
  if (permissions.includes("capacite.consulter")) return true;
  return (await tx.equipe.count({ where: { responsableId: utilisateurId, actif: true } })) > 0;
}
