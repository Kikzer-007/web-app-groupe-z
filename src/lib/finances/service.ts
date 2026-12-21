import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import {
  transactionPour,
  type ContexteAcces,
  type DbContextuel,
  type DbTransaction,
} from "@/lib/db";
import {
  bornesAnnee,
  indicateurs,
  seuilsFranchis,
  SEUILS_BUDGET,
  titreTacheDepassement,
  type CodeSeuil,
  type Seuils,
  totalBudget,
  type FiltresBudgets,
  type FiltresHonoraires,
  type FiltresRentabilite,
  type HonoraireSaisi,
  type LigneBudgetSaisie,
  type SommesRentabilite,
  type StatutHonoraire,
} from "./regles";

/**
 * Budgets des mandats (FMS lot 3, étape 3.0), sous RLS : le responsable du
 * mandat et la direction (budget.gerer, rentabilite.consulter) les lisent ;
 * la base décide qui les écrit (app_peut_gerer_budget) et contrôle que la
 * prestation d'une ligne appartient au mandat.
 */

export type Resultat = { ok: true } | { ok: false; erreur: string };

const MESSAGES_BASE = [
  "Cette prestation ne fait pas partie du mandat.",
  "Une ligne de budget reste à son mandat.",
] as const;

export function messageBudget(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  const connu = MESSAGES_BASE.find((m) => texte.includes(m));
  if (connu) {
    return connu;
  }
  if (/budget_mandat_ligne|P2002/.test(texte)) {
    return "Cette prestation a déjà une ligne de budget pour cette année.";
  }
  if (/row-level security|42501|P2025|introuvable/i.test(texte)) {
    return "Modification refusée : seuls le responsable du mandat et la direction tiennent le budget, et jamais celui d'un mandat terminé.";
  }
  if (/check constraint|23514/i.test(texte)) {
    return "Saisie refusée par la base (valeurs incohérentes).";
  }
  return "L'enregistrement a échoué.";
}

/** Le module est-il activé ? (le responsable y accède sans permission du module). */
export async function moduleOuvert(db: DbContextuel, code: string): Promise<boolean> {
  const m = await db.module.findUnique({ where: { code }, select: { actif: true } });
  return m?.actif ?? false;
}

export function lire<T>(utilisateur: UtilisateurConnecte, fn: (tx: DbTransaction) => Promise<T>) {
  return transactionPour(utilisateur.contexte, fn);
}

const selectLigne = {
  id: true,
  annee: true,
  minutes: true,
  montant: true,
  tarifHoraire: true,
  remarque: true,
  updatedAt: true,
  prestation: { select: { id: true, code: true, libelle: true, tarifHoraireVente: true } },
  modifiePar: { select: { prenom: true, nom: true } },
} as const;

/** Budget d'un mandat pour une année, et ce qu'il faut pour le saisir. */
export async function chargerBudgetMandat(tx: DbTransaction, mandatId: string, annee: number) {
  const [lignes, prestations, annees] = await Promise.all([
    tx.budgetMandat.findMany({
      where: { mandatId, annee },
      select: selectLigne,
      orderBy: [{ prestation: { ordre: "asc" } }, { createdAt: "asc" }],
    }),
    tx.mandatPrestation.findMany({
      where: { mandatId },
      select: {
        realisePar: true,
        prestation: {
          select: { id: true, libelle: true, tarifHoraireVente: true, unite: true, ordre: true },
        },
      },
      orderBy: { prestation: { ordre: "asc" } },
    }),
    tx.budgetMandat.findMany({
      where: { mandatId },
      select: { annee: true },
      distinct: ["annee"],
      orderBy: { annee: "desc" },
    }),
  ]);
  // Lignes sans prestation (« tout le mandat ») en tête.
  lignes.sort((a, b) => Number(a.prestation !== null) - Number(b.prestation !== null));
  return {
    lignes,
    prestations: prestations.map((p) => ({ ...p.prestation, realisePar: p.realisePar })),
    anneesBudgetees: annees.map((a) => a.annee),
  };
}
export type BudgetMandat = Awaited<ReturnType<typeof chargerBudgetMandat>>;

/** Crée ou modifie une ligne. Une ligne que la RLS écarte n'est pas modifiée : refus. */
export async function enregistrerLigneBudget(
  tx: DbTransaction,
  s: LigneBudgetSaisie,
): Promise<void> {
  const donnees = {
    annee: s.annee,
    prestationId: s.prestationId ?? null,
    minutes: s.heures ?? null,
    montant: s.montant ?? null,
    tarifHoraire: s.tarifHoraire ?? null,
    remarque: s.remarque ?? null,
  };
  if (s.id) {
    const { count } = await tx.budgetMandat.updateMany({
      where: { id: s.id, mandatId: s.mandatId },
      data: donnees,
    });
    if (count === 0) {
      throw new Error("introuvable");
    }
    return;
  }
  await tx.budgetMandat.create({ data: { mandatId: s.mandatId, ...donnees } });
}

export async function supprimerLigneBudget(
  tx: DbTransaction,
  id: string,
  mandatId: string,
): Promise<void> {
  const { count } = await tx.budgetMandat.deleteMany({ where: { id, mandatId } });
  if (count === 0) {
    throw new Error("introuvable");
  }
}

/**
 * Reprend le budget d'une année dans une autre : seules les lignes absentes
 * de l'année cible, et dont la prestation fait encore partie du mandat.
 * Renvoie le nombre de lignes créées.
 */
export async function copierBudget(
  tx: DbTransaction,
  mandatId: string,
  de: number,
  vers: number,
): Promise<number> {
  const [source, cible, prestations] = await Promise.all([
    tx.budgetMandat.findMany({ where: { mandatId, annee: de } }),
    tx.budgetMandat.findMany({ where: { mandatId, annee: vers }, select: { prestationId: true } }),
    tx.mandatPrestation.findMany({ where: { mandatId }, select: { prestationId: true } }),
  ]);
  const dejaLa = new Set(cible.map((c) => c.prestationId));
  const duMandat = new Set(prestations.map((p) => p.prestationId));
  const aCopier = source.filter(
    (l) => !dejaLa.has(l.prestationId) && (l.prestationId === null || duMandat.has(l.prestationId)),
  );
  for (const l of aCopier) {
    await tx.budgetMandat.create({
      data: {
        mandatId,
        annee: vers,
        prestationId: l.prestationId,
        minutes: l.minutes,
        montant: l.montant,
        tarifHoraire: l.tarifHoraire,
        remarque: l.remarque,
      },
    });
  }
  return aCopier.length;
}

/** Lignes de budget de l'année, sur les mandats visibles (liste et export). */
export async function chargerBudgets(tx: DbTransaction, filtres: FiltresBudgets, plafond: number) {
  return tx.budgetMandat.findMany({
    where: {
      annee: filtres.annee,
      mandat: {
        ...(filtres.entite ? { entite: { code: filtres.entite } } : {}),
        ...(filtres.responsable
          ? { membres: { some: { role: "responsable", utilisateurId: filtres.responsable } } }
          : {}),
      },
    },
    select: {
      ...selectLigne,
      mandat: {
        select: {
          id: true,
          numero: true,
          statut: true,
          modeFacturation: true,
          entite: { select: { code: true } },
          client: { select: { id: true, nom: true, numeroGroupe: true } },
          membres: {
            where: { role: "responsable" },
            select: { utilisateur: { select: { id: true, prenom: true, nom: true } } },
          },
        },
      },
    },
    orderBy: [{ mandat: { numero: "asc" } }, { prestation: { ordre: "asc" } }],
    take: plafond,
  });
}
export type LigneBudgetListe = Awaited<ReturnType<typeof chargerBudgets>>[number];

// ---------------------------------------------------------------------------
// Honoraires facturés (étape 3.1). La base pose l'entité (celle du mandat),
// vérifie la prestation et l'auteur ; la RLS réserve la saisie à
// honoraire.saisir (direction et back-office, L3-2) sur les mandats visibles.

const MESSAGES_HONORAIRES = [
  "Cette prestation ne fait pas partie du mandat.",
  "Un honoraire reste à son mandat.",
  "Un honoraire d'un client effacé ne se modifie plus.",
] as const;

/** Mandat introuvable (ou caché par la RLS). Une classe : le message d'une
 * erreur Prisma cite le code source voisin, on ne peut pas s'y fier. */
class MandatInconnu extends Error {}

export function messageHonoraire(erreur: unknown): string {
  if (erreur instanceof MandatInconnu) {
    return "Aucun mandat visible ne porte ce numéro.";
  }
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  const connu = MESSAGES_HONORAIRES.find((m) => texte.includes(m));
  if (connu) {
    return connu;
  }
  if (/honoraire_numero_facture|P2002/.test(texte)) {
    return "Ce numéro de facture existe déjà pour cette entité.";
  }
  if (/row-level security|42501|P2025|introuvable/i.test(texte)) {
    return "Modification refusée : la saisie des honoraires est réservée à la direction et au back-office, sur les mandats qu'ils voient.";
  }
  if (/check constraint|23514/i.test(texte)) {
    return "Saisie refusée par la base (valeurs incohérentes).";
  }
  return "L'enregistrement a échoué.";
}

const jour = (d: string) => new Date(`${d}T00:00:00Z`);

const selectHonoraire = {
  id: true,
  dateFacture: true,
  periodeDu: true,
  periodeAu: true,
  montant: true,
  statut: true,
  numeroFacture: true,
  source: true,
  remarque: true,
  clientEfface: true,
  updatedAt: true,
  entite: { select: { code: true } },
  prestation: { select: { id: true, libelle: true } },
  modifiePar: { select: { prenom: true, nom: true } },
} as const;

/** Honoraires d'un mandat pour une année civile (date de facture). */
export async function chargerHonorairesMandat(tx: DbTransaction, mandatId: string, annee: number) {
  return tx.honoraire.findMany({
    where: {
      mandatId,
      dateFacture: { gte: jour(`${annee}-01-01`), lt: jour(`${annee + 1}-01-01`) },
    },
    select: selectHonoraire,
    orderBy: [{ dateFacture: "desc" }, { createdAt: "desc" }],
  });
}
export type HonoraireMandat = Awaited<ReturnType<typeof chargerHonorairesMandat>>[number];

/**
 * Crée ou corrige un honoraire. Le mandat se donne par son identifiant ou
 * par son numéro (« M-000123 ») ; un numéro que la RLS cache est inconnu.
 * Renvoie l'identifiant du mandat.
 */
export async function enregistrerHonoraire(tx: DbTransaction, s: HonoraireSaisi): Promise<string> {
  const donnees = {
    dateFacture: jour(s.dateFacture),
    periodeDu: s.periodeDu ? jour(s.periodeDu) : null,
    periodeAu: s.periodeAu ? jour(s.periodeAu) : null,
    montant: s.montant,
    statut: s.statut,
    numeroFacture: s.numeroFacture ?? null,
    prestationId: s.prestationId ?? null,
    remarque: s.remarque ?? null,
  };
  if (s.id) {
    const existant = await tx.honoraire.findUnique({
      where: { id: s.id },
      select: { mandatId: true },
    });
    if (!existant?.mandatId) {
      throw new Error("introuvable");
    }
    const { count } = await tx.honoraire.updateMany({ where: { id: s.id }, data: donnees });
    if (count === 0) {
      throw new Error("introuvable");
    }
    return existant.mandatId;
  }
  let mandatId = s.mandatId;
  if (!mandatId && s.mandatNumero) {
    const m = await tx.mandat.findFirst({
      where: { numero: s.mandatNumero },
      select: { id: true },
    });
    mandatId = m?.id;
  }
  if (!mandatId) {
    throw new MandatInconnu();
  }
  const m = await tx.mandat.findUnique({ where: { id: mandatId }, select: { entiteId: true } });
  if (!m) {
    throw new MandatInconnu();
  }
  // L'entité est reposée par la base ; on la donne pour la contrainte de clé.
  await tx.honoraire.create({ data: { mandatId, entiteId: m.entiteId, ...donnees } });
  return mandatId;
}

/** Change le statut (encaissé, annulé, ou de retour à facturé). */
export async function changerStatutHonoraire(
  tx: DbTransaction,
  id: string,
  statut: StatutHonoraire,
): Promise<string> {
  const existant = await tx.honoraire.findUnique({ where: { id }, select: { mandatId: true } });
  if (!existant?.mandatId) {
    throw new Error("introuvable");
  }
  const { count } = await tx.honoraire.updateMany({ where: { id }, data: { statut } });
  if (count === 0) {
    throw new Error("introuvable");
  }
  return existant.mandatId;
}

/** Honoraires de l'année, sur les mandats visibles (liste et export). */
export async function chargerHonoraires(
  tx: DbTransaction,
  filtres: FiltresHonoraires,
  plafond: number,
) {
  return tx.honoraire.findMany({
    where: {
      dateFacture: {
        gte: jour(`${filtres.annee}-01-01`),
        lt: jour(`${filtres.annee + 1}-01-01`),
      },
      ...(filtres.entite ? { entite: { code: filtres.entite } } : {}),
      ...(filtres.statut ? { statut: filtres.statut } : {}),
    },
    select: {
      ...selectHonoraire,
      mandat: {
        select: {
          id: true,
          numero: true,
          client: { select: { id: true, nom: true, numeroGroupe: true } },
          membres: {
            where: { role: "responsable" },
            select: { utilisateur: { select: { prenom: true, nom: true } } },
          },
        },
      },
    },
    orderBy: [{ dateFacture: "desc" }, { createdAt: "desc" }],
    take: plafond,
  });
}
export type LigneHonoraireListe = Awaited<ReturnType<typeof chargerHonoraires>>[number];

// ---------------------------------------------------------------------------
// Rentabilité (étape 3.3). La base calcule et décide (app_rentabilite_mandats) :
// rien pour un mandat dont on n'est ni responsable ni lecteur de la
// rentabilité ; coût interne et marge vides sans rentabilite.consulter.

type LigneSql = {
  mandat_id: string;
  minutes_validees: bigint;
  minutes_soumises: bigint;
  valeur_temps: { toString(): string };
  minutes_sans_tarif: bigint;
  cout_interne: { toString(): string } | null;
  minutes_sans_cout: bigint | null;
  honoraires: { toString(): string };
};

export async function sommesRentabilite(
  tx: DbTransaction,
  mandatIds: readonly string[],
  annee: number,
): Promise<Map<string, SommesRentabilite>> {
  if (mandatIds.length === 0) return new Map();
  const { du, au } = bornesAnnee(annee);
  const lignes = await tx.$queryRaw<LigneSql[]>`
    SELECT * FROM app_rentabilite_mandats(${[...mandatIds]}::text[], ${du}::date, ${au}::date)`;
  return new Map(
    lignes.map((l) => [
      l.mandat_id,
      {
        minutesValidees: Number(l.minutes_validees),
        minutesSoumises: Number(l.minutes_soumises),
        valeurTemps: Number(l.valeur_temps.toString()),
        minutesSansTarif: Number(l.minutes_sans_tarif),
        coutInterne: l.cout_interne === null ? null : Number(l.cout_interne.toString()),
        minutesSansCout: l.minutes_sans_cout === null ? null : Number(l.minutes_sans_cout),
        honoraires: Number(l.honoraires.toString()),
      },
    ]),
  );
}

/** Rentabilité d'un mandat sur une année, avec son budget. null : rien à montrer. */
export async function chargerRentabiliteMandat(tx: DbTransaction, mandatId: string, annee: number) {
  const [sommes, budget, seuils] = await Promise.all([
    sommesRentabilite(tx, [mandatId], annee),
    tx.budgetMandat.findMany({
      where: { mandatId, annee },
      select: { minutes: true, montant: true },
    }),
    chargerSeuils(tx),
  ]);
  const s = sommes.get(mandatId);
  if (!s) return null;
  const totalB = totalBudget(budget);
  const b = {
    minutes: budget.some((l) => l.minutes !== null) ? totalB.minutes : null,
    montant: budget.some((l) => l.montant !== null) ? totalB.montant : null,
  };
  return { sommes: s, budget: b, indicateurs: indicateurs(s, b, seuils), seuils };
}
export type RentabiliteMandat = NonNullable<Awaited<ReturnType<typeof chargerRentabiliteMandat>>>;

/**
 * Portefeuille : les mandats visibles de l'entité (non terminés, ou qui ont
 * un budget, des heures ou des honoraires dans l'année), avec leur budget et
 * leurs sommes. Plafonné.
 */
export async function chargerPortefeuille(
  tx: DbTransaction,
  filtres: FiltresRentabilite,
  plafond: number,
) {
  const { du, au } = bornesAnnee(filtres.annee);
  const debut = new Date(`${du}T00:00:00Z`);
  const fin = new Date(`${au}T00:00:00Z`);
  const mandats = await tx.mandat.findMany({
    where: {
      ...(filtres.entite ? { entite: { code: filtres.entite } } : {}),
      OR: [
        { statut: { not: "termine" } },
        { budgets: { some: { annee: filtres.annee } } },
        { honoraires: { some: { dateFacture: { gte: debut, lte: fin } } } },
        { saisiesTemps: { some: { date: { gte: debut, lte: fin } } } },
      ],
    },
    select: {
      id: true,
      numero: true,
      statut: true,
      modeFacturation: true,
      entite: { select: { code: true } },
      client: { select: { id: true, nom: true, numeroGroupe: true } },
      membres: {
        where: { role: "responsable" },
        select: { utilisateur: { select: { prenom: true, nom: true } } },
      },
      budgets: { where: { annee: filtres.annee }, select: { minutes: true, montant: true } },
    },
    orderBy: { numero: "asc" },
    take: plafond,
  });
  const [sommes, seuils] = await Promise.all([
    sommesRentabilite(
      tx,
      mandats.map((m) => m.id),
      filtres.annee,
    ),
    chargerSeuils(tx),
  ]);
  const lignes = mandats.flatMap((m) => {
    const s = sommes.get(m.id);
    if (!s) return [];
    const t = totalBudget(m.budgets);
    const budget = {
      minutes: m.budgets.some((l) => l.minutes !== null) ? t.minutes : null,
      montant: m.budgets.some((l) => l.montant !== null) ? t.montant : null,
    };
    const ind = indicateurs(s, budget, seuils);
    return [{ mandat: m, budget, sommes: s, indicateurs: ind }];
  });
  return filtres.depassement
    ? lignes.filter(
        (l) => l.indicateurs.etat === "avertissement" || l.indicateurs.etat === "depasse",
      )
    : lignes;
}
export type LigneRentabilite = Awaited<ReturnType<typeof chargerPortefeuille>>[number];

// ---------------------------------------------------------------------------
// Dépassements (étape 3.4 ; § 7, L3-5). Seuils réglés par la direction ;
// le cron quotidien note chaque seuil franchi (une fois par mandat, année et
// seuil) et crée alors une tâche au responsable du mandat.

export const ACTEUR_DEPASSEMENTS = "depassements";

export type ReglageSeuils = Seuils & { taches: Record<CodeSeuil, boolean> };

export async function chargerReglageSeuils(tx: DbTransaction): Promise<ReglageSeuils> {
  const lignes = await tx.seuilBudget.findMany();
  const de = (code: CodeSeuil) => lignes.find((l) => l.code === code);
  return {
    avertissement: (de("avertissement")?.pourcent ?? SEUILS_BUDGET.avertissement * 100) / 100,
    depassement: (de("depassement")?.pourcent ?? SEUILS_BUDGET.depassement * 100) / 100,
    taches: {
      avertissement: de("avertissement")?.creerTache ?? true,
      depassement: de("depassement")?.creerTache ?? true,
    },
  };
}

export async function chargerSeuils(tx: DbTransaction): Promise<Seuils> {
  const r = await chargerReglageSeuils(tx);
  return { avertissement: r.avertissement, depassement: r.depassement };
}

/**
 * Règle les deux seuils (en %). La base garde l'avertissement sous le
 * dépassement à chaque écriture : on écrit d'abord celui qui ne croise pas
 * l'autre.
 */
export async function enregistrerSeuils(
  tx: DbTransaction,
  s: {
    avertissement: number;
    depassement: number;
    tacheAvertissement: boolean;
    tacheDepassement: boolean;
  },
): Promise<void> {
  const ecrire = async (code: CodeSeuil, pourcent: number, creerTache: boolean) => {
    const { count } = await tx.seuilBudget.updateMany({
      where: { code },
      data: { pourcent, creerTache },
    });
    if (count === 0) throw new Error("introuvable");
  };
  const actuel = await chargerReglageSeuils(tx);
  const depassementMonte = s.depassement >= Math.round(actuel.depassement * 100);
  if (depassementMonte) {
    await ecrire("depassement", s.depassement, s.tacheDepassement);
    await ecrire("avertissement", s.avertissement, s.tacheAvertissement);
  } else {
    await ecrire("avertissement", s.avertissement, s.tacheAvertissement);
    await ecrire("depassement", s.depassement, s.tacheDepassement);
  }
}

export function messageSeuils(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (texte.includes("L'avertissement doit rester sous le dépassement.")) {
    return "L'avertissement doit rester sous le dépassement.";
  }
  if (/row-level security|42501|introuvable/i.test(texte)) {
    return "Modification refusée : seule la direction règle les seuils.";
  }
  return "L'enregistrement a échoué.";
}

export type BilanDepassements = {
  mandats: number;
  alertes: number;
  taches: number;
  erreurs: string[];
};

/**
 * Passe quotidienne (cron) : mandats non terminés budgétés pour l'année ;
 * chaque seuil franchi et pas encore noté crée son alerte et, si le réglage
 * le demande, une tâche au responsable. Idempotent : on peut relancer.
 */
export async function verifierDepassements(
  options: { requete?: ContexteAcces["requete"]; aujourdhui?: Date } = {},
): Promise<BilanDepassements> {
  const contexte: ContexteAcces = {
    type: "systeme",
    libelle: ACTEUR_DEPASSEMENTS,
    requete: options.requete,
  };
  const aujourdhui = options.aujourdhui ?? new Date();
  const annee = aujourdhui.getUTCFullYear();
  const bilan: BilanDepassements = { mandats: 0, alertes: 0, taches: 0, erreurs: [] };
  const lignes = await transactionPour(contexte, (tx) => mandatsAVerifier(tx, annee));
  bilan.mandats = lignes.length;
  const echeance = new Date(
    Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), aujourdhui.getUTCDate() + 7),
  );
  for (const l of lignes) {
    const nouveaux = l.franchis.filter((f) => !l.dejaNotes.has(f.seuil));
    if (nouveaux.length === 0) continue;
    try {
      await transactionPour(contexte, async (tx) => {
        for (const f of nouveaux) {
          const alerte = await tx.alerteBudget.create({
            data: {
              mandatId: l.id,
              annee,
              seuil: f.seuil,
              mesure: f.mesure,
              part: f.part.toFixed(3),
            },
            select: { id: true },
          });
          bilan.alertes++;
          if (l.reglage.taches[f.seuil] && l.responsableId) {
            await tx.tache.create({
              data: {
                clientId: l.clientId,
                entiteId: l.entiteId,
                mandatId: l.id,
                alerteBudgetId: alerte.id,
                titre: titreTacheDepassement(l.numero, annee, f.seuil, l.reglage),
                description: `${f.mesure === "heures" ? "Heures validées" : "Valeur du temps"} : ${Math.round(f.part * 100)} % du budget ${annee}. Vérifiez le budget, la facturation ou l'avancement du mandat.`,
                echeance,
                priorite: f.seuil === "depassement" ? "haute" : "normale",
                responsableId: l.responsableId,
              },
            });
            bilan.taches++;
          }
        }
      });
    } catch (e) {
      bilan.erreurs.push(
        `${l.numero} : ${e instanceof Error ? e.message.split("\n").at(-1) : String(e)}`,
      );
    }
  }
  return bilan;
}

async function mandatsAVerifier(tx: DbTransaction, annee: number) {
  const reglage = await chargerReglageSeuils(tx);
  const mandats = await tx.mandat.findMany({
    where: { statut: { not: "termine" }, budgets: { some: { annee } } },
    select: {
      id: true,
      numero: true,
      clientId: true,
      entiteId: true,
      membres: { where: { role: "responsable" }, select: { utilisateurId: true } },
      budgets: { where: { annee }, select: { minutes: true, montant: true } },
      alertesBudget: { where: { annee }, select: { seuil: true } },
    },
    orderBy: { numero: "asc" },
  });
  const sommes = await sommesRentabilite(
    tx,
    mandats.map((m) => m.id),
    annee,
  );
  return mandats.flatMap((m) => {
    const s = sommes.get(m.id);
    if (!s) return [];
    const t = totalBudget(m.budgets);
    const ind = indicateurs(
      s,
      {
        minutes: m.budgets.some((b) => b.minutes !== null) ? t.minutes : null,
        montant: m.budgets.some((b) => b.montant !== null) ? t.montant : null,
      },
      reglage,
    );
    return [
      {
        id: m.id,
        numero: m.numero,
        clientId: m.clientId,
        entiteId: m.entiteId,
        responsableId: m.membres[0]?.utilisateurId ?? null,
        franchis: seuilsFranchis(ind, reglage),
        dejaNotes: new Set(m.alertesBudget.map((a) => a.seuil)),
        reglage,
      },
    ];
  });
}

/** Seuil le plus haut franchi par mandat pour l'année (pastilles), sous RLS. */
export async function chargerAlertesMandats(
  tx: DbTransaction,
  mandatIds: readonly string[],
  annee: number,
): Promise<Map<string, CodeSeuil>> {
  if (mandatIds.length === 0) return new Map();
  const alertes = await tx.alerteBudget.findMany({
    where: { mandatId: { in: [...mandatIds] }, annee },
    select: { mandatId: true, seuil: true },
  });
  const plus = new Map<string, CodeSeuil>();
  for (const a of alertes) {
    if (a.seuil === "depassement" || !plus.has(a.mandatId)) {
      plus.set(a.mandatId, a.seuil as CodeSeuil);
    }
  }
  return plus;
}

/** Accueil : mes mandats (comme responsable) au-delà d'un seuil cette année. */
export async function chargerMesDepassements(
  tx: DbTransaction,
  utilisateurId: string,
  annee: number,
) {
  const alertes = await tx.alerteBudget.findMany({
    where: {
      annee,
      mandat: {
        statut: { not: "termine" },
        membres: { some: { utilisateurId, role: "responsable" } },
      },
    },
    select: {
      seuil: true,
      mesure: true,
      part: true,
      atteinteLe: true,
      mandat: { select: { id: true, numero: true, client: { select: { nom: true } } } },
    },
    orderBy: { atteinteLe: "desc" },
  });
  const parMandat = new Map<string, (typeof alertes)[number]>();
  for (const a of alertes) {
    const deja = parMandat.get(a.mandat.id);
    if (!deja || (a.seuil === "depassement" && deja.seuil !== "depassement")) {
      parMandat.set(a.mandat.id, a);
    }
  }
  return [...parMandat.values()];
}
export type MesDepassements = Awaited<ReturnType<typeof chargerMesDepassements>>;
