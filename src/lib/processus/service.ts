import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type ContexteAcces, type DbTransaction } from "@/lib/db";

/** Lectures partagées avec le lancement : faites dans une transaction (voir `lire`). */
type Db = DbTransaction;

/** Lecture sous le contexte de l'utilisateur, dans une transaction. */
export function lire<T>(utilisateur: UtilisateurConnecte, fn: (tx: DbTransaction) => Promise<T>) {
  return transactionPour(utilisateur.contexte, fn);
}
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { etatEtape, type FiltresAvancement } from "./avancement";
import {
  bornesPeriode,
  libellePeriode,
  periodeALancer,
  type TachePrevue,
  periodeValide,
  planifierLancement,
  type EtapeModele,
  type SaisieEtape,
  type SaisieLancement,
  type SaisieModele,
} from "./regles";

/**
 * Modèles de processus et processus lancés (FMS lot 2, étape 2.3), sous RLS :
 * modèles tenus par `processus.gerer`, lancement par `processus.lancer` sur un
 * mandat dont on est membre (ou périmètre « tout »), tâches créées au nom de
 * celui qui lance. La base refuse boucles, incohérences et doublons.
 */

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

const MESSAGES_BASE = [
  "Cette dépendance créerait une boucle entre les étapes.",
  "Une étape ne dépend que d'étapes du même modèle.",
  "Le modèle de processus n'est pas de l'entité du mandat.",
] as const;
function messageBase(erreur: unknown): string | null {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/modele_processus_entite_id_libelle_key|Unique constraint.*libelle/.test(texte)) {
    return "Un modèle porte déjà ce libellé dans cette entité.";
  }
  if (/processus_modele_id_mandat_id_periode_key|Unique constraint.*periode/.test(texte)) {
    return "Ce processus est déjà lancé sur ce mandat pour cette période.";
  }
  return MESSAGES_BASE.find((m) => texte.includes(m)) ?? null;
}

async function avecMessages(operation: () => Promise<Resultat>): Promise<Resultat> {
  try {
    return await operation();
  } catch (erreur) {
    const message = messageBase(erreur);
    if (message) return { ok: false, erreur: message };
    throw erreur;
  }
}

// ---------------------------------------------------------------------------
// Modèles

export async function chargerModeles(db: Db) {
  return db.modeleProcessus.findMany({
    include: {
      entite: { select: { code: true } },
      prestation: { select: { id: true, libelle: true } },
      _count: { select: { etapes: true, processus: true } },
    },
    orderBy: [{ actif: "desc" }, { libelle: "asc" }],
  });
}

export async function chargerModele(db: Db, id: string) {
  return db.modeleProcessus.findUnique({
    where: { id },
    include: {
      entite: { select: { id: true, code: true } },
      prestation: { select: { id: true, libelle: true } },
      etapes: {
        include: {
          prestation: { select: { id: true, libelle: true } },
          dependances: { select: { dependDeId: true } },
        },
        orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
      },
      _count: { select: { processus: true } },
    },
  });
}
export type ModeleCharge = NonNullable<Awaited<ReturnType<typeof chargerModele>>>;

export function etapesDuModele(modele: ModeleCharge): EtapeModele[] {
  return modele.etapes.map((e) => ({
    id: e.id,
    ordre: e.ordre,
    titre: e.titre,
    description: e.description,
    role: e.role,
    delaiJours: e.delaiJours,
    dureePrevueMinutes: e.dureePrevueMinutes,
    prestationId: e.prestationId,
    dependDe: e.dependances.map((d) => d.dependDeId),
  }));
}

/** Crée ou modifie un modèle (sans ses étapes). */
export async function enregistrerModele(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieModele,
): Promise<Resultat> {
  if (!utilisateur.entites.includes(saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const entite = await tx.entite.findUniqueOrThrow({
        where: { code: saisie.entite },
        select: { id: true },
      });
      if (saisie.prestationId) {
        const prestation = await tx.prestation.findUnique({
          where: { id: saisie.prestationId },
          select: { entiteId: true },
        });
        if (!prestation || prestation.entiteId !== entite.id) {
          return { ok: false, erreur: "Prestation introuvable dans cette entité." };
        }
      }
      const donnees = {
        entiteId: entite.id,
        libelle: saisie.libelle,
        description: saisie.description ?? null,
        prestationId: saisie.prestationId ?? null,
        recurrence: saisie.recurrence,
        actif: saisie.actif,
      };
      if (saisie.modeleId) {
        const modifies = await tx.modeleProcessus.updateMany({
          where: { id: saisie.modeleId },
          data: donnees,
        });
        return modifies.count === 0
          ? { ok: false, erreur: "Modèle introuvable." }
          : { ok: true, id: saisie.modeleId };
      }
      const cree = await tx.modeleProcessus.create({ data: donnees, select: { id: true } });
      return { ok: true, id: cree.id };
    }),
  );
}

/** Crée ou modifie une étape et remplace ses dépendances. */
export async function enregistrerEtape(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieEtape,
): Promise<Resultat> {
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const modele = await tx.modeleProcessus.findUnique({
        where: { id: saisie.modeleId },
        select: { id: true },
      });
      if (!modele) {
        return { ok: false, erreur: "Modèle introuvable." };
      }
      const donnees = {
        ordre: saisie.ordre,
        titre: saisie.titre,
        description: saisie.description ?? null,
        role: saisie.role ?? null,
        delaiJours: saisie.delaiJours,
        dureePrevueMinutes: saisie.dureePrevue ?? null,
        prestationId: saisie.prestationId ?? null,
        controleRequis: saisie.controleRequis ?? false,
        checklistId: saisie.controleRequis ? (saisie.checklistId ?? null) : null,
      };
      let etapeId = saisie.etapeId;
      if (etapeId) {
        const modifiees = await tx.modeleEtape.updateMany({
          where: { id: etapeId, modeleId: modele.id },
          data: donnees,
        });
        if (modifiees.count === 0) {
          return { ok: false, erreur: "Étape introuvable." };
        }
        await tx.modeleEtapeDependance.deleteMany({ where: { etapeId } });
      } else {
        etapeId = (
          await tx.modeleEtape.create({
            data: { ...donnees, modeleId: modele.id },
            select: { id: true },
          })
        ).id;
      }
      for (const dependDeId of new Set(saisie.dependDe)) {
        if (dependDeId === etapeId) continue;
        await tx.modeleEtapeDependance.create({ data: { etapeId, dependDeId } });
      }
      return { ok: true, id: etapeId };
    }),
  );
}

export async function supprimerEtape(
  utilisateur: UtilisateurConnecte,
  etapeId: string,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const etape = await tx.modeleEtape.findUnique({
      where: { id: etapeId },
      select: { id: true, modeleId: true },
    });
    if (!etape) {
      return { ok: false, erreur: "Étape introuvable." };
    }
    const supprimees = await tx.modeleEtape.deleteMany({ where: { id: etape.id } });
    return supprimees.count === 0
      ? { ok: false, erreur: "Vous ne pouvez pas supprimer cette étape." }
      : { ok: true, id: etape.modeleId };
  });
}

// ---------------------------------------------------------------------------
// Lancement

/** Modèles actifs de l'entité du mandat, avec leurs étapes. */
export async function chargerModelesLancables(db: Db, entiteId: string) {
  return db.modeleProcessus.findMany({
    where: { entiteId, actif: true, etapes: { some: {} } },
    select: { id: true, libelle: true, recurrence: true },
    orderBy: { libelle: "asc" },
  });
}

async function donneesLancement(db: Db, mandatId: string, modeleId: string) {
  // Requêtes successives : appelée aussi dans une transaction (une connexion).
  const mandat = await db.mandat.findUnique({
    where: { id: mandatId },
    select: {
      id: true,
      clientId: true,
      entiteId: true,
      statut: true,
      prestations: { select: { prestationId: true, realisePar: true } },
      membres: {
        select: { utilisateurId: true, role: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  const modele = await chargerModele(db, modeleId);
  return { mandat, modele };
}

/**
 * Aperçu du lancement (sans rien écrire) : tâches prévues, étapes ignorées,
 * ou la raison qui empêche de lancer.
 */
export async function previsualiserLancement(
  db: Db,
  utilisateur: UtilisateurConnecte,
  saisie: SaisieLancement,
  aujourdhui: Date = aujourdhuiUtc(),
) {
  const { mandat, modele } = await donneesLancement(db, saisie.mandatId, saisie.modeleId);
  if (!mandat || !modele || !modele.actif || modele.entite.id !== mandat.entiteId) {
    return { ok: false as const, erreur: "Modèle ou mandat introuvable." };
  }
  // Même règle que la politique d'insertion (app_processus_lancable).
  const [droit] = await db.$queryRaw<
    { ok: boolean }[]
  >`SELECT app_processus_lancable(${mandat.id}) AS ok`;
  if (!droit?.ok) {
    return {
      ok: false as const,
      erreur: "Seule l'équipe du mandat lance un processus, sur un mandat ni suspendu ni terminé.",
    };
  }
  if (!periodeValide(modele.recurrence, saisie.periode)) {
    return { ok: false as const, erreur: "Période invalide pour ce modèle." };
  }
  const existant = await db.processus.findFirst({
    where: { modeleId: modele.id, mandatId: mandat.id, periode: saisie.periode },
    select: { id: true },
  });
  if (existant) {
    return {
      ok: false as const,
      erreur: `« ${modele.libelle} » est déjà lancé pour ${libellePeriode(saisie.periode)}.`,
    };
  }
  const plan = planifierLancement(etapesDuModele(modele), mandat, utilisateur.id, aujourdhui);
  if (plan.taches.length === 0) {
    return {
      ok: false as const,
      erreur: "Aucune étape à créer : les prestations du modèle ne sont pas réalisées par nous.",
    };
  }
  return { ok: true as const, modele, mandat, plan };
}

export async function lancerProcessus(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieLancement,
): Promise<Resultat> {
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const apercu = await previsualiserLancement(tx, utilisateur, saisie);
      if (!apercu.ok) {
        return apercu;
      }
      const id = await ecrireProcessus(tx, {
        modele: apercu.modele,
        mandat: apercu.mandat,
        taches: apercu.plan.taches,
        periode: saisie.periode,
        lanceParId: utilisateur.id,
      });
      return { ok: true, id };
    }),
  );
}

/**
 * Écrit un processus et ses tâches (une par étape gardée), puis leurs
 * dépendances : les triggers de l'étape 2.1 mettent les suivantes en attente.
 * `lanceParId` null : lancement automatique (cron).
 */
async function ecrireProcessus(
  tx: DbTransaction,
  donnees: {
    modele: { id: string; libelle: string };
    mandat: { id: string; clientId: string; entiteId: string };
    taches: readonly TachePrevue[];
    periode: string;
    lanceParId: string | null;
  },
): Promise<string> {
  const { modele, mandat, taches, lanceParId } = donnees;
  const processus = await tx.processus.create({
    data: {
      modeleId: modele.id,
      mandatId: mandat.id,
      periode: donnees.periode,
      lanceParId,
      automatique: lanceParId === null,
    },
    select: { id: true },
  });
  const periode = libellePeriode(donnees.periode);
  const tacheDe = new Map<string, string>();
  for (const t of taches) {
    const cree = await tx.tache.create({
      data: {
        titre: t.titre,
        description: [t.description, `${modele.libelle} · ${periode}`].filter(Boolean).join("\n\n"),
        clientId: mandat.clientId,
        entiteId: mandat.entiteId,
        mandatId: mandat.id,
        processusId: processus.id,
        etapeId: t.etapeId,
        responsableId: t.responsableId,
        creeParId: lanceParId,
        priorite: "normale",
        echeance: t.echeance,
        delaiDeblocageJours: t.delaiJours,
        dureePrevueMinutes: t.dureePrevueMinutes,
      },
      select: { id: true },
    });
    tacheDe.set(t.etapeId, cree.id);
  }
  for (const t of taches) {
    for (const prealable of t.dependDe) {
      await tx.tacheDependance.create({
        data: {
          tacheId: tacheDe.get(t.etapeId)!,
          bloqueeParId: tacheDe.get(prealable)!,
          creeParId: lanceParId,
        },
      });
    }
  }
  return processus.id;
}

// ---------------------------------------------------------------------------
// Lancement automatique (étape 2.4)

export const ACTEUR_PROCESSUS = "processus";

export type BilanLancements = {
  lances: number;
  /** Mandats sans équipe ou dont aucune étape n'est à faire. */
  ignores: number;
  erreurs: { modele: string; mandat: string; message: string }[];
};

/**
 * Cron quotidien : pour chaque modèle actif à lancement automatique, lance la
 * période due (`periodeALancer`) sur chaque mandat actif de son entité qui a
 * la prestation du modèle « réalisée par nous » et qui avait commencé avant la
 * fin de la période. Un processus existant, même annulé, n'est jamais
 * recréé. Chaque mandat a sa transaction : une erreur n'arrête pas les autres.
 */
export async function lancerProcessusAutomatiques(
  options: { requete?: ContexteAcces["requete"]; aujourdhui?: Date } = {},
): Promise<BilanLancements> {
  const contexte: ContexteAcces = {
    type: "systeme",
    libelle: ACTEUR_PROCESSUS,
    requete: options.requete,
  };
  const aujourdhui = options.aujourdhui ?? aujourdhuiUtc();
  const bilan: BilanLancements = { lances: 0, ignores: 0, erreurs: [] };
  const modeles = await transactionPour(contexte, (tx) =>
    tx.modeleProcessus.findMany({
      where: { actif: true, lancement: { not: "manuel" }, etapes: { some: {} } },
      select: { id: true },
      orderBy: { libelle: "asc" },
    }),
  );
  for (const { id } of modeles) {
    const modele = await transactionPour(contexte, (tx) => chargerModele(tx, id));
    if (!modele || !modele.prestationId) continue;
    const periode = periodeALancer(modele.lancement, modele.recurrence, aujourdhui);
    if (!periode) continue;
    const { au } = bornesPeriode(periode);
    const mandats = await transactionPour(contexte, (tx) =>
      tx.mandat.findMany({
        where: {
          entiteId: modele.entite.id,
          statut: "actif",
          OR: [{ debut: null }, { debut: { lt: au } }],
          prestations: { some: { prestationId: modele.prestationId!, realisePar: "nous" } },
          processus: { none: { modeleId: modele.id, periode } },
        },
        select: {
          id: true,
          numero: true,
          clientId: true,
          entiteId: true,
          prestations: { select: { prestationId: true, realisePar: true } },
          membres: { select: { utilisateurId: true, role: true }, orderBy: { createdAt: "asc" } },
        },
        orderBy: { numero: "asc" },
      }),
    );
    const etapes = etapesDuModele(modele);
    for (const mandat of mandats) {
      const repli =
        mandat.membres.find((m) => m.role === "responsable")?.utilisateurId ??
        mandat.membres[0]?.utilisateurId;
      if (!repli) {
        bilan.ignores += 1;
        continue;
      }
      const plan = planifierLancement(etapes, mandat, repli, aujourdhui);
      if (plan.taches.length === 0) {
        bilan.ignores += 1;
        continue;
      }
      try {
        await transactionPour(contexte, (tx) =>
          ecrireProcessus(tx, { modele, mandat, taches: plan.taches, periode, lanceParId: null }),
        );
        bilan.lances += 1;
      } catch (erreur) {
        bilan.erreurs.push({
          modele: modele.libelle,
          mandat: mandat.numero,
          // Dernière ligne : le message de la base, sans le contexte Prisma.
          message: (erreur instanceof Error ? erreur.message : String(erreur))
            .trim()
            .split("\n")
            .at(-1)!
            .slice(0, 300),
        });
      }
    }
  }
  return bilan;
}

/** Annule un processus et ses tâches encore ouvertes. */
export async function annulerProcessus(
  utilisateur: UtilisateurConnecte,
  processusId: string,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const processus = await tx.processus.findUnique({
      where: { id: processusId },
      select: { id: true, statut: true, mandatId: true },
    });
    if (!processus) {
      return { ok: false, erreur: "Processus introuvable." };
    }
    if (processus.statut !== "en_cours") {
      return { ok: false, erreur: "Seul un processus en cours peut être annulé." };
    }
    const modifies = await tx.processus.updateMany({
      where: { id: processus.id },
      data: { statut: "annule" },
    });
    if (modifies.count === 0) {
      return { ok: false, erreur: "Vous ne pouvez pas annuler ce processus." };
    }
    await tx.tache.updateMany({
      where: { processusId: processus.id, statut: { notIn: ["terminee", "annulee"] } },
      data: { statut: "annulee", termineeLe: null },
    });
    return { ok: true, id: processus.mandatId };
  });
}

/** Processus d'un mandat, avec l'avancement de leurs tâches (RLS des tâches). */
export async function chargerProcessusMandat(db: Db, mandatId: string) {
  const processus = await db.processus.findMany({
    where: { mandatId },
    include: {
      modele: { select: { libelle: true } },
      lancePar: { select: { prenom: true, nom: true } },
      taches: { select: { statut: true } },
    },
    orderBy: [{ lanceLe: "desc" }],
  });
  return processus.map(({ taches, ...p }) => ({
    ...p,
    total: taches.length,
    terminees: taches.filter((t) => t.statut === "terminee" || t.statut === "annulee").length,
  }));
}

// ---------------------------------------------------------------------------
// Avancement (étape 2.4, écran 5)

/** Modèles qui ont au moins un processus visible, pour le choix de l'écran. */
export async function chargerModelesSuivis(db: Db) {
  return db.modeleProcessus.findMany({
    where: { processus: { some: {} } },
    select: {
      id: true,
      libelle: true,
      entite: { select: { code: true } },
      etapes: { select: { id: true, ordre: true, titre: true }, orderBy: [{ ordre: "asc" }] },
    },
    orderBy: { libelle: "asc" },
  });
}

/**
 * Processus d'un modèle avec la tâche de chaque étape (RLS : processus avec
 * leur mandat ; une tâche invisible compte comme non prévue). Au plus
 * `plafond` lignes, les plus récentes périodes d'abord.
 */
export async function chargerAvancement(
  db: Db,
  modeleId: string,
  filtres: FiltresAvancement,
  options: { aujourdhui: Date; plafond?: number },
) {
  const { aujourdhui, plafond = 500 } = options;
  const lignes = await db.processus.findMany({
    where: {
      modeleId,
      ...(filtres.periode ? { periode: filtres.periode } : {}),
      ...(filtres.statut === "tous" ? {} : { statut: "en_cours" as const }),
      ...(filtres.responsable
        ? {
            mandat: {
              membres: {
                some: { utilisateurId: filtres.responsable, role: "responsable" as const },
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      periode: true,
      statut: true,
      automatique: true,
      mandat: {
        select: {
          id: true,
          numero: true,
          client: { select: { id: true, nom: true, numeroGroupe: true } },
          membres: {
            where: { role: "responsable" },
            select: { utilisateur: { select: { id: true, prenom: true, nom: true } } },
          },
        },
      },
      taches: {
        select: {
          id: true,
          etapeId: true,
          statut: true,
          echeance: true,
          responsable: { select: { prenom: true, nom: true } },
        },
      },
    },
    orderBy: [{ periode: "desc" }, { mandat: { client: { nom: "asc" } } }],
    take: plafond,
  });
  const resultat = lignes.map((p) => {
    const parEtape = new Map(p.taches.map((t) => [t.etapeId, t]));
    const etats = new Map(
      [...parEtape.entries()].map(([etapeId, t]) => [etapeId, etatEtape(t, aujourdhui)]),
    );
    return {
      ...p,
      responsable: p.mandat.membres[0]?.utilisateur ?? null,
      parEtape,
      etats,
      enRetard: [...etats.values()].includes("en_retard"),
    };
  });
  return filtres.retard ? resultat.filter((l) => l.enRetard) : resultat;
}
export type LigneAvancement = Awaited<ReturnType<typeof chargerAvancement>>[number];
