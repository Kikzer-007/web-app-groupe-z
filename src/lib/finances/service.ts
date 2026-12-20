import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbContextuel, type DbTransaction } from "@/lib/db";
import type { FiltresBudgets, LigneBudgetSaisie } from "./regles";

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
