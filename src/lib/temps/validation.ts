import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbTransaction, type Prisma } from "@/lib/db";
import { bornesMois, semaineIso, type Decision, type FiltresTemps } from "./regles";

/**
 * Validation des temps, verrouillage du mois, heures d'un mandat et export
 * (FMS lot 2, étape 2.6). La base décide qui valide (jamais soi-même ; la
 * direction dans ses entités ; le responsable du mandat pour son mandat) et
 * refuse tout changement sur un mois verrouillé.
 */

export type Resultat = { ok: true; nombre: number } | { ok: false; erreur: string };

const MESSAGES = [
  "Ce mois est verrouillé.",
  "Ce mois est encore ouvert à la saisie (jusqu'au 5 du mois suivant).",
  "Des heures de ce mois attendent encore leur validation.",
  "Changement de statut impossible.",
] as const;

async function avecMessages(operation: () => Promise<Resultat>): Promise<Resultat> {
  try {
    return await operation();
  } catch (erreur) {
    const texte = erreur instanceof Error ? erreur.message : String(erreur);
    const message = MESSAGES.find((m) => texte.includes(m));
    if (message) return { ok: false, erreur: message };
    if (/row-level security/.test(texte)) return { ok: false, erreur: "Action refusée." };
    if (/Unique constraint|P2002/.test(texte))
      return { ok: false, erreur: "Ce mois est déjà verrouillé." };
    throw erreur;
  }
}

// ---------------------------------------------------------------------------
// À valider

/** Saisies que l'utilisateur peut valider (miroir de `app_temps_validable`). */
export function filtreValidable(utilisateur: UtilisateurConnecte): Prisma.SaisieTempsWhereInput {
  const ou: Prisma.SaisieTempsWhereInput[] = [
    { mandat: { membres: { some: { utilisateurId: utilisateur.id, role: "responsable" } } } },
  ];
  if (utilisateur.permissions.includes("temps.valider")) {
    ou.push({ entite: { code: { in: [...utilisateur.entites] } } });
  }
  return { utilisateurId: { not: utilisateur.id }, OR: ou };
}

const SELECTION_LIGNE = {
  id: true,
  date: true,
  minutes: true,
  facturable: true,
  commentaire: true,
  statut: true,
  utilisateur: { select: { id: true, prenom: true, nom: true } },
  client: { select: { nom: true, numeroGroupe: true } },
  mandat: { select: { numero: true } },
  tache: { select: { titre: true } },
  prestation: { select: { libelle: true } },
  activite: { select: { libelle: true } },
} as const;

export type SaisieAValider = Prisma.SaisieTempsGetPayload<{ select: typeof SELECTION_LIGNE }>;

export type GroupeAValider = {
  cle: string;
  personne: { id: string; prenom: string; nom: string };
  semaine: string;
  saisies: SaisieAValider[];
  minutes: number;
};

/** Heures soumises à valider, par personne et par semaine. */
export async function chargerAValider(tx: DbTransaction, utilisateur: UtilisateurConnecte) {
  const saisies = await tx.saisieTemps.findMany({
    where: { ...filtreValidable(utilisateur), statut: "soumis" },
    select: SELECTION_LIGNE,
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  const groupes = new Map<string, GroupeAValider>();
  for (const s of saisies) {
    const semaine = semaineIso(s.date);
    const cle = `${s.utilisateur.id}|${semaine}`;
    let g = groupes.get(cle);
    if (!g) {
      g = { cle, personne: s.utilisateur, semaine, saisies: [], minutes: 0 };
      groupes.set(cle, g);
    }
    g.saisies.push(s);
    g.minutes += s.minutes;
  }
  return [...groupes.values()].sort(
    (a, b) =>
      a.semaine.localeCompare(b.semaine) ||
      `${a.personne.nom} ${a.personne.prenom}`.localeCompare(
        `${b.personne.nom} ${b.personne.prenom}`,
      ),
  );
}

/** Valide ou refuse, en lot, les saisies soumises cochées. */
export async function deciderSaisies(
  utilisateur: UtilisateurConnecte,
  decision: Decision,
): Promise<Resultat> {
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const { count } = await tx.saisieTemps.updateMany({
        where: { id: { in: decision.ids }, statut: "soumis", ...filtreValidable(utilisateur) },
        data:
          decision.decision === "valider"
            ? { statut: "valide" }
            : { statut: "refuse", motifRefus: decision.motif! },
      });
      if (count === 0) return { ok: false, erreur: "Aucune saisie à traiter : rechargez la page." };
      return { ok: true, nombre: count };
    }),
  );
}

// ---------------------------------------------------------------------------
// Verrouillage du mois

export type EtatMois = {
  mois: string;
  verrouille: { le: Date; par: string | null } | null;
  parStatut: Record<"brouillon" | "soumis" | "valide" | "refuse", number>;
  /** Personnes qui ont encore des heures non soumises ou refusées. */
  enRetard: { nom: string; minutes: number }[];
};

/** État des mois récents pour la direction (sous RLS : `temps.consulter`). */
export async function chargerEtatMois(
  tx: DbTransaction,
  mois: readonly string[],
): Promise<EtatMois[]> {
  const verrous = await tx.periodeTemps.findMany({
    where: { mois: { in: [...mois] } },
    select: {
      mois: true,
      verrouilleLe: true,
      verrouillePar: { select: { prenom: true, nom: true } },
    },
  });
  const resultat: EtatMois[] = [];
  for (const m of mois) {
    const { du, au } = bornesMois(m);
    const saisies = await tx.saisieTemps.findMany({
      where: { date: { gte: du, lte: au } },
      select: { minutes: true, statut: true, utilisateur: { select: { prenom: true, nom: true } } },
    });
    const parStatut = { brouillon: 0, soumis: 0, valide: 0, refuse: 0 };
    const retard = new Map<string, number>();
    for (const s of saisies) {
      parStatut[s.statut] += s.minutes;
      if (s.statut === "brouillon" || s.statut === "refuse") {
        const nom = `${s.utilisateur.prenom} ${s.utilisateur.nom}`;
        retard.set(nom, (retard.get(nom) ?? 0) + s.minutes);
      }
    }
    const v = verrous.find((x) => x.mois === m);
    resultat.push({
      mois: m,
      verrouille: v
        ? {
            le: v.verrouilleLe,
            par: v.verrouillePar ? `${v.verrouillePar.prenom} ${v.verrouillePar.nom}` : null,
          }
        : null,
      parStatut,
      enRetard: [...retard.entries()]
        .map(([nom, minutes]) => ({ nom, minutes }))
        .sort((a, b) => a.nom.localeCompare(b.nom)),
    });
  }
  return resultat;
}

export async function verrouillerMois(
  utilisateur: UtilisateurConnecte,
  mois: string,
): Promise<Resultat> {
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      await tx.periodeTemps.create({ data: { mois } });
      return { ok: true, nombre: 1 };
    }),
  );
}

export async function deverrouillerMois(
  utilisateur: UtilisateurConnecte,
  mois: string,
): Promise<Resultat> {
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const { count } = await tx.periodeTemps.deleteMany({ where: { mois } });
      return count
        ? { ok: true, nombre: count }
        : { ok: false, erreur: "Ce mois n'est pas verrouillé." };
    }),
  );
}

// ---------------------------------------------------------------------------
// Heures d'un mandat (fiche mandat)

export type HeuresMandat = {
  totalMinutes: number;
  valideesMinutes: number;
  prevuMinutes: number;
  parPrestation: { libelle: string; minutes: number }[];
  parPersonne: { nom: string; minutes: number; valideesMinutes: number }[];
};

/** Heures d'un mandat, telles que l'utilisateur peut les voir (RLS). */
export async function chargerHeuresMandat(
  tx: DbTransaction,
  mandatId: string,
): Promise<HeuresMandat> {
  const [saisies, taches] = await Promise.all([
    tx.saisieTemps.findMany({
      where: { mandatId },
      select: {
        minutes: true,
        statut: true,
        prestation: { select: { libelle: true } },
        tache: { select: { etape: { select: { prestation: { select: { libelle: true } } } } } },
        utilisateur: { select: { prenom: true, nom: true } },
      },
    }),
    tx.tache.aggregate({
      where: { mandatId, statut: { not: "annulee" } },
      _sum: { dureePrevueMinutes: true },
    }),
  ]);
  const prestations = new Map<string, number>();
  const personnes = new Map<string, { minutes: number; valideesMinutes: number }>();
  let total = 0;
  let validees = 0;
  for (const s of saisies) {
    total += s.minutes;
    if (s.statut === "valide") validees += s.minutes;
    const p = s.prestation?.libelle ?? s.tache?.etape?.prestation?.libelle ?? "Sans prestation";
    prestations.set(p, (prestations.get(p) ?? 0) + s.minutes);
    const nom = `${s.utilisateur.prenom} ${s.utilisateur.nom}`;
    const x = personnes.get(nom) ?? { minutes: 0, valideesMinutes: 0 };
    x.minutes += s.minutes;
    if (s.statut === "valide") x.valideesMinutes += s.minutes;
    personnes.set(nom, x);
  }
  return {
    totalMinutes: total,
    valideesMinutes: validees,
    prevuMinutes: taches._sum.dureePrevueMinutes ?? 0,
    parPrestation: [...prestations.entries()]
      .map(([libelle, minutes]) => ({ libelle, minutes }))
      .sort((a, b) => b.minutes - a.minutes),
    parPersonne: [...personnes.entries()]
      .map(([nom, x]) => ({ nom, ...x }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

// ---------------------------------------------------------------------------
// Export des temps

export async function chargerTempsExport(
  tx: DbTransaction,
  filtres: FiltresTemps,
  plafond: number,
) {
  return tx.saisieTemps.findMany({
    where: {
      date: {
        ...(filtres.du ? { gte: new Date(`${filtres.du}T00:00:00Z`) } : {}),
        ...(filtres.au ? { lte: new Date(`${filtres.au}T00:00:00Z`) } : {}),
      },
      ...(filtres.personne ? { utilisateurId: filtres.personne } : {}),
      ...(filtres.statut ? { statut: filtres.statut } : {}),
    },
    select: {
      ...SELECTION_LIGNE,
      entite: { select: { code: true } },
      validePar: { select: { prenom: true, nom: true } },
      valideLe: true,
      motifRefus: true,
      clientEfface: true,
    },
    orderBy: [{ date: "asc" }, { utilisateur: { nom: "asc" } }, { createdAt: "asc" }],
    take: plafond,
  });
}
