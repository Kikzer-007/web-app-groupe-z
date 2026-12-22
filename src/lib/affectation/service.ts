import "server-only";
import { ajouterJours, lundiDe } from "@/lib/capacite/regles";
import type { DbTransaction } from "@/lib/db";
import { classer, PROPOSITIONS_MAX, SEMAINES_DISPONIBILITE, type Candidat } from "./regles";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Propositions d'affectation (FMS lot 4, étape 4.3). Les compétences se lisent
 * avec les droits de l'utilisateur (RLS) ; la disponibilité vient de
 * `app_disponibilite` (heures libres seulement, module Cockpit ouvert).
 */
export async function proposerAffectation(
  tx: DbTransaction,
  {
    prestationIds,
    equipeId,
    parmi,
    exclure = [],
    aujourdhui,
    limite,
  }: {
    prestationIds: readonly string[];
    /** Équipe du responsable du mandat (ou de la tâche) : ses membres d'abord. */
    equipeId: string | null;
    /** Personnes qu'on peut choisir (la liste du formulaire) ; toutes si absent. */
    parmi?: readonly string[];
    exclure?: readonly string[];
    aujourdhui: Date;
    limite?: number;
  },
): Promise<Candidat[]> {
  const exclus = new Set(exclure);
  const permis = parmi ? new Set(parmi) : null;
  const garder = (id: string) => !exclus.has(id) && (!permis || permis.has(id));
  const fiche = {
    utilisateurId: true,
    equipeId: true,
    equipe: { select: { libelle: true } },
    utilisateur: { select: { prenom: true, nom: true } },
  } as const;
  const actif = { statut: "actif" as const, utilisateur: { actif: true } };

  const base = new Map<string, Omit<Candidat, "libreMinutes" | "avecCapacite">>();
  if (prestationIds.length > 0) {
    const competences = await tx.competence.findMany({
      where: {
        prestationId: { in: [...prestationIds] },
        niveau: { rang: { gt: 0 }, actif: true },
        collaborateur: actif,
      },
      select: {
        collaborateur: { select: fiche },
        niveau: { select: { rang: true, libelle: true } },
        prestation: { select: { libelle: true } },
      },
    });
    for (const c of competences) {
      const id = c.collaborateur.utilisateurId;
      if (!garder(id)) continue;
      const deja = base.get(id);
      if (deja?.niveau && deja.niveau.rang >= c.niveau.rang) continue;
      base.set(id, {
        utilisateurId: id,
        prenom: c.collaborateur.utilisateur.prenom,
        nom: c.collaborateur.utilisateur.nom,
        equipe: c.collaborateur.equipe?.libelle ?? null,
        memeEquipe: equipeId !== null && c.collaborateur.equipeId === equipeId,
        niveau: { ...c.niveau, prestation: c.prestation.libelle },
      });
    }
  } else if (equipeId) {
    // Sans prestation connue : les membres de l'équipe, par disponibilité.
    const membres = await tx.collaborateur.findMany({
      where: { equipeId, ...actif },
      select: fiche,
    });
    for (const m of membres) {
      if (!garder(m.utilisateurId)) continue;
      base.set(m.utilisateurId, {
        utilisateurId: m.utilisateurId,
        prenom: m.utilisateur.prenom,
        nom: m.utilisateur.nom,
        equipe: m.equipe?.libelle ?? null,
        memeEquipe: true,
        niveau: null,
      });
    }
  }
  const tries = classer(await avecDisponibilite(tx, [...base.values()], aujourdhui));
  return limite ? tries.slice(0, limite) : tries;
}

/** Ajoute les heures libres des prochaines semaines (`app_disponibilite`). */
async function avecDisponibilite(
  tx: DbTransaction,
  base: readonly Omit<Candidat, "libreMinutes" | "avecCapacite">[],
  aujourdhui: Date,
): Promise<Candidat[]> {
  if (base.length === 0) return [];
  const du = lundiDe(aujourdhui);
  const au = ajouterJours(du, 7 * SEMAINES_DISPONIBILITE - 1);
  const dispo = await tx.$queryRaw<
    { utilisateur_id: string; libre_minutes: bigint; avec_capacite: boolean }[]
  >`SELECT * FROM app_disponibilite(${base.map((c) => c.utilisateurId)}::text[], ${iso(du)}::date, ${iso(au)}::date)`;
  const parId = new Map(dispo.map((d) => [d.utilisateur_id, d]));
  return base.map((c): Candidat => {
    const d = parId.get(c.utilisateurId);
    return {
      ...c,
      libreMinutes: d ? Number(d.libre_minutes) : null,
      avecCapacite: d ? d.avec_capacite : true,
    };
  });
}

/**
 * Contrôleurs possibles d'une tâche (FMS lot 5, étape 5.6 ; plan § 6). La
 * base dit qui (`app_controleurs_possibles`, jamais l'auteur du travail) ; les
 * contrôleurs du mandat d'abord, puis son responsable, puis les autres.
 */
export async function proposerControleurs(
  tx: DbTransaction,
  tache: { id: string; etapeId: string | null; mandatId: string | null; responsableId: string },
  aujourdhui: Date,
): Promise<Candidat[]> {
  const possibles = await tx.$queryRaw<{ utilisateur_id: string; role_mandat: string | null }[]>`
    SELECT * FROM app_controleurs_possibles(${tache.id})`;
  if (possibles.length === 0) return [];
  const ids = possibles.map((p) => p.utilisateur_id);
  const { prestationIds } = await contexteTache(tx, tache);
  const [personnes, competences] = await Promise.all([
    tx.utilisateur.findMany({
      where: { id: { in: ids } },
      select: { id: true, prenom: true, nom: true },
    }),
    tx.competence.findMany({
      where: {
        prestationId: { in: prestationIds },
        niveau: { rang: { gte: 4 } },
        collaborateur: { utilisateurId: { in: ids } },
      },
      select: {
        collaborateur: { select: { utilisateurId: true } },
        niveau: { select: { rang: true, libelle: true } },
        prestation: { select: { libelle: true } },
      },
    }),
  ]);
  const roles: Record<string, string> = { controleur: "Contrôleur", responsable: "Responsable" };
  // L'ordre de la base est gardé ; une personne que la RLS cache n'apparaît pas.
  const base = possibles.flatMap((p) => {
    const personne = personnes.find((x) => x.id === p.utilisateur_id);
    if (!personne) return [];
    const c = competences.find((x) => x.collaborateur.utilisateurId === p.utilisateur_id);
    return [
      {
        utilisateurId: personne.id,
        prenom: personne.prenom,
        nom: personne.nom,
        equipe: null,
        memeEquipe: false,
        niveau: c ? { ...c.niveau, prestation: c.prestation.libelle } : null,
        ...(p.role_mandat ? { roleMandat: roles[p.role_mandat] ?? p.role_mandat } : {}),
      },
    ];
  });
  return avecDisponibilite(tx, base.slice(0, PROPOSITIONS_MAX), aujourdhui);
}

/** Équipe d'une personne (collaborateur actif), ou null. */
export async function equipeDe(tx: DbTransaction, utilisateurId: string | null | undefined) {
  if (!utilisateurId) return null;
  const c = await tx.collaborateur.findUnique({
    where: { utilisateurId },
    select: { equipeId: true },
  });
  return c?.equipeId ?? null;
}

/**
 * Ce qui guide la proposition pour une tâche : la prestation de son étape de
 * processus, sinon celles que nous réalisons sur son mandat ; l'équipe du
 * responsable du mandat, sinon celle du responsable actuel de la tâche.
 */
export async function contexteTache(
  tx: DbTransaction,
  tache: { etapeId: string | null; mandatId: string | null; responsableId: string },
): Promise<{ prestationIds: string[]; equipeId: string | null }> {
  const [etape, prestations, responsableMandat] = await Promise.all([
    tache.etapeId
      ? tx.modeleEtape.findUnique({ where: { id: tache.etapeId }, select: { prestationId: true } })
      : null,
    tache.mandatId
      ? tx.mandatPrestation.findMany({
          where: { mandatId: tache.mandatId, realisePar: "nous" },
          select: { prestationId: true },
        })
      : [],
    tache.mandatId
      ? tx.mandatMembre.findFirst({
          where: { mandatId: tache.mandatId, role: "responsable" },
          select: { utilisateurId: true },
        })
      : null,
  ]);
  return {
    prestationIds: etape?.prestationId
      ? [etape.prestationId]
      : prestations.map((p) => p.prestationId),
    equipeId: await equipeDe(tx, responsableMandat?.utilisateurId ?? tache.responsableId),
  };
}
