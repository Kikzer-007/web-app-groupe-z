import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbTransaction } from "@/lib/db";
import { periodeN1, type FiltresCockpit } from "@/lib/cockpit/regles";
import { lireIndicateurs, type IndicateursCommerciaux, type LigneIndicateur } from "./indicateurs";
import {
  codeDepuisLibelle,
  messageCrm,
  regrouperEtapes,
  type Etapes,
  type SaisieEtapes,
  type SaisieReferentiel,
} from "./regles";

/**
 * Référentiels du pipeline (FMS lot 5, étape 5.4), sous RLS : lus par tous,
 * tenus par `crm.parametrer` (la base le vérifie). Une valeur utilisée ne
 * s'efface pas, elle se désactive.
 */

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

const echec = (erreur: unknown, defaut: string): Resultat => ({
  ok: false,
  erreur: messageCrm(erreur) ?? defaut,
});

export async function chargerEtapes(tx: DbTransaction): Promise<Etapes> {
  const lignes = await tx.etapePipeline.findMany({
    select: { statut: true, libelle: true, probabilite: true, entite: { select: { code: true } } },
  });
  return regrouperEtapes(lignes.map((l) => ({ ...l, entite: l.entite.code })));
}

export async function enregistrerEtapes(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieEtapes,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const entite = await tx.entite.findUniqueOrThrow({
        where: { code: saisie.entite },
        select: { id: true },
      });
      for (const e of saisie.etapes) {
        await tx.etapePipeline.upsert({
          where: { entiteId_statut: { entiteId: entite.id, statut: e.statut } },
          create: { entiteId: entite.id, ...e },
          update: { libelle: e.libelle, probabilite: e.probabilite },
        });
      }
      return { ok: true as const, id: entite.id };
    });
  } catch (erreur) {
    return echec(erreur, "Les étapes n'ont pas pu être enregistrées.");
  }
}

export type LigneReferentiel = { id: string; libelle: string; ordre: number; actif: boolean };

const ORDRE = [{ actif: "desc" as const }, { ordre: "asc" as const }, { libelle: "asc" as const }];
const CHAMPS = { id: true, libelle: true, ordre: true, actif: true } as const;

export async function chargerMotifsPerte(
  tx: DbTransaction,
  actifsSeuls = true,
): Promise<LigneReferentiel[]> {
  return tx.motifPerte.findMany({
    where: actifsSeuls ? { actif: true } : {},
    orderBy: ORDRE,
    select: CHAMPS,
  });
}

export async function chargerOriginesTout(tx: DbTransaction): Promise<LigneReferentiel[]> {
  return tx.origineProspect.findMany({ orderBy: ORDRE, select: CHAMPS });
}

/** Ajout ou modification d'une origine de prospect ou d'un motif de perte. */
export async function enregistrerReferentiel(
  utilisateur: UtilisateurConnecte,
  liste: "origine" | "motif",
  saisie: SaisieReferentiel,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const data = { libelle: saisie.libelle, ordre: saisie.ordre ?? 50, actif: saisie.actif };
      if (saisie.id) {
        const n =
          liste === "origine"
            ? await tx.origineProspect.updateMany({ where: { id: saisie.id }, data })
            : await tx.motifPerte.updateMany({ where: { id: saisie.id }, data });
        return n.count === 1
          ? { ok: true as const, id: saisie.id }
          : { ok: false as const, erreur: "Valeur introuvable." };
      }
      // Code technique tiré du libellé, rendu unique au besoin.
      const base = codeDepuisLibelle(saisie.libelle);
      const pris = new Set(
        (liste === "origine"
          ? await tx.origineProspect.findMany({ select: { code: true } })
          : await tx.motifPerte.findMany({ select: { code: true } })
        ).map((l) => l.code),
      );
      let code = base;
      for (let i = 2; pris.has(code); i++) code = `${base}_${i}`;
      const cree =
        liste === "origine"
          ? await tx.origineProspect.create({ data: { ...data, code }, select: { id: true } })
          : await tx.motifPerte.create({ data: { ...data, code }, select: { id: true } });
      return { ok: true as const, id: cree.id };
    });
  } catch (erreur) {
    return echec(erreur, "La valeur n'a pas pu être enregistrée.");
  }
}

// --- Indicateurs commerciaux (étape 5.5) --------------------------------------------------------

const jourIso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Indicateurs de la période et de la même période de l'année précédente
 * (L4-7). La base vérifie `crm.consulter` et les entités autorisées
 * (`app_indicateurs_commerciaux`) ; sans droit, tout est vide.
 */
export async function chargerIndicateursCommerciaux(
  tx: DbTransaction,
  filtres: Pick<FiltresCockpit, "periode" | "entite">,
): Promise<{ actuel: IndicateursCommerciaux; precedent: IndicateursCommerciaux }> {
  const entites = filtres.entite
    ? (await tx.entite.findMany({ where: { code: filtres.entite }, select: { id: true } })).map(
        (e) => e.id,
      )
    : null;
  const lire = async (du: Date, au: Date) =>
    lireIndicateurs(
      await tx.$queryRaw<LigneIndicateur[]>`
        SELECT code, cle, nombre, montant FROM app_indicateurs_commerciaux(
          ${entites}::text[], ${jourIso(du)}::date, ${jourIso(au)}::date)`,
    );
  const n1 = periodeN1(filtres.periode);
  const [actuel, precedent] = await Promise.all([
    lire(filtres.periode.du, filtres.periode.au),
    lire(n1.du, n1.au),
  ]);
  return { actuel, precedent };
}
