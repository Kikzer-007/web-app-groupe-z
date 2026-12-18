import "server-only";
import type { EcheanceStatut, EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { courriel } from "@/lib/courriel";
import {
  dbPour,
  transactionPour,
  type ContexteAcces,
  type DbContextuel,
  type DbTransaction,
  type Prisma,
} from "@/lib/db";
import { nomCollaborateur } from "@/lib/format";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  bornesMois,
  documentCompatible,
  LIBELLES_STATUT_DEMANDE,
  LIBELLES_STATUT_ECHEANCE,
  messageRelanceClient,
  planifierRelances,
  recalculerRelances,
  relanceDue,
  STATUTS_ECHEANCE_OUVERTS,
  titreTacheRelance,
  transitionDemandeAutorisee,
  type FiltresEcheances,
  type SaisieDemandePiece,
  type SaisieEcheance,
  type SaisieModificationEcheance,
  type SaisieTraitementDemande,
} from "./regles";

/**
 * Échéances, relances et demandes de pièces sous RLS (phase 3, étape 5).
 * Une échéance est une donnée d'entité ; ses relances sont créées avec elle
 * et recalculées quand sa date change. L'envoi des relances dues tourne sous
 * l'acteur système « relances » (cron Vercel ou Windmill) : courriel au client,
 * tâche au collaborateur responsable. Les triggers journalisent chaque écriture.
 */

export type Resultat = { ok: true; id: string; message?: string } | { ok: false; erreur: string };

export const ACTEUR_RELANCES = "relances";

const INCLUSION_ECHEANCE = {
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  entite: { select: { code: true } },
  responsable: { select: { prenom: true, nom: true } },
  relances: {
    select: {
      id: true,
      destinataire: true,
      joursAvant: true,
      prevueLe: true,
      envoyeeLe: true,
      canal: true,
      statut: true,
      message: true,
    },
    orderBy: [{ prevueLe: "asc" as const }],
  },
  demandes: { select: { id: true, libelle: true, statut: true } },
} satisfies Prisma.EcheanceInclude;

export type EcheanceChargee = Prisma.EcheanceGetPayload<{ include: typeof INCLUSION_ECHEANCE }> & {
  responsable: { prenom: string; nom: string } | null;
};

function filtreCommun(
  utilisateur: Pick<UtilisateurConnecte, "entites">,
  filtres: Pick<FiltresEcheances, "entite" | "type" | "responsable" | "statut">,
): Prisma.EcheanceWhereInput {
  const entites: EntiteCode[] = filtres.entite ? [filtres.entite] : [...utilisateur.entites];
  return {
    entite: { code: { in: entites } },
    client: { statut: { not: "efface" } },
    ...(filtres.type ? { type: filtres.type } : {}),
    ...(filtres.responsable ? { responsableId: filtres.responsable } : {}),
    ...(filtres.statut ? { statut: filtres.statut } : {}),
  };
}

/** Échéances d'un mois (vue calendrier), des entités du collaborateur. */
export async function chargerEcheancesMois(
  db: DbContextuel,
  utilisateur: Pick<UtilisateurConnecte, "entites">,
  filtres: Pick<FiltresEcheances, "entite" | "type" | "responsable" | "statut">,
  mois: string,
): Promise<EcheanceChargee[]> {
  if (utilisateur.entites.length === 0) return [];
  const { du, au } = bornesMois(mois);
  return db.echeance.findMany({
    where: { ...filtreCommun(utilisateur, filtres), date: { gte: du, lt: au } },
    include: INCLUSION_ECHEANCE,
    orderBy: [{ date: "asc" }, { libelle: "asc" }],
  });
}

/** Vue liste : à partir d'aujourd'hui (ou tout si un statut est filtré), 200 au plus par défaut. */
export async function chargerEcheancesListe(
  db: DbContextuel,
  utilisateur: Pick<UtilisateurConnecte, "entites">,
  filtres: Pick<FiltresEcheances, "entite" | "type" | "responsable" | "statut">,
  aujourdhui = aujourdhuiUtc(),
  /** 200 à l'écran ; plus pour un export. */
  plafond = 200,
): Promise<EcheanceChargee[]> {
  if (utilisateur.entites.length === 0) return [];
  return db.echeance.findMany({
    where: {
      ...filtreCommun(utilisateur, filtres),
      ...(filtres.statut
        ? {}
        : { statut: { in: [...STATUTS_ECHEANCE_OUVERTS] }, date: { gte: aujourdhui } }),
    },
    include: INCLUSION_ECHEANCE,
    orderBy: [{ date: "asc" }, { libelle: "asc" }],
    take: plafond,
  });
}

export async function chargerEcheance(
  db: DbContextuel,
  id: string,
): Promise<EcheanceChargee | null> {
  return db.echeance.findUnique({ where: { id }, include: INCLUSION_ECHEANCE });
}

/** Échéances ouvertes d'un client (fiche, liaison d'une demande de pièce). */
export async function chargerEcheancesClient(db: DbContextuel, clientId: string) {
  return db.echeance.findMany({
    where: { clientId, statut: { in: [...STATUTS_ECHEANCE_OUVERTS] } },
    select: { id: true, libelle: true, date: true, entite: { select: { code: true } } },
    orderBy: [{ date: "asc" }],
  });
}

async function responsableValide(tx: DbTransaction, id: string): Promise<boolean> {
  return (await tx.utilisateur.count({ where: { id, actif: true } })) === 1;
}

export async function creerEcheance(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieEcheance,
  aujourdhui = aujourdhuiUtc(),
): Promise<Resultat> {
  if (!utilisateur.entites.includes(saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const client = await tx.client.findFirst({
      where: { numeroGroupe: saisie.clientNumero, statut: { not: "efface" } },
      select: { id: true },
    });
    if (!client) {
      return { ok: false, erreur: `Client ${saisie.clientNumero} introuvable.` };
    }
    const entite = await tx.entite.findUniqueOrThrow({
      where: { code: saisie.entite },
      select: { id: true },
    });
    const responsableId = saisie.responsableId ?? utilisateur.id;
    if (!(await responsableValide(tx, responsableId))) {
      return { ok: false, erreur: "Responsable introuvable." };
    }
    const cree = await tx.echeance.create({
      data: {
        clientId: client.id,
        entiteId: entite.id,
        type: saisie.type,
        libelle: saisie.libelle,
        date: saisie.date,
        source: "manuelle",
        referenceExterne: saisie.referenceExterne ?? null,
        responsableId,
        relancesClient: saisie.relancesClient,
        relancesCollaborateur: saisie.relancesCollaborateur,
        notes: saisie.notes ?? null,
        creeParId: utilisateur.id,
        relances: { create: planifierRelances(saisie, aujourdhui) },
      },
      select: { id: true, relances: { select: { id: true } } },
    });
    return {
      ok: true,
      id: cree.id,
      message: `Échéance créée, ${cree.relances.length} relance${cree.relances.length > 1 ? "s" : ""} planifiée${cree.relances.length > 1 ? "s" : ""}.`,
    };
  });
}

/**
 * Modification : libellé, date, statut, responsable, relances. Une échéance
 * traitée ou annulée n'a plus de relance prévue ; une date qui change
 * replanifie les relances encore prévues (celles déjà envoyées restent).
 */
export async function modifierEcheance(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieModificationEcheance,
  aujourdhui = aujourdhuiUtc(),
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const e = await tx.echeance.findUnique({
      where: { id: saisie.echeanceId },
      select: {
        id: true,
        relances: {
          select: { id: true, destinataire: true, joursAvant: true, prevueLe: true, statut: true },
        },
      },
    });
    if (!e) {
      return { ok: false, erreur: "Échéance introuvable." };
    }
    const responsableId = saisie.responsableId;
    if (responsableId && !(await responsableValide(tx, responsableId))) {
      return { ok: false, erreur: "Responsable introuvable." };
    }
    await tx.echeance.update({
      where: { id: e.id },
      data: {
        libelle: saisie.libelle,
        date: saisie.date,
        statut: saisie.statut,
        ...(responsableId ? { responsableId } : {}),
        relancesClient: saisie.relancesClient,
        relancesCollaborateur: saisie.relancesCollaborateur,
        notes: saisie.notes ?? null,
      },
    });
    const ouverte = STATUTS_ECHEANCE_OUVERTS.includes(saisie.statut);
    const plan = recalculerRelances(
      e.relances,
      ouverte ? planifierRelances(saisie, aujourdhui) : [],
    );
    if (plan.aCreer.length > 0) {
      await tx.relance.createMany({
        data: plan.aCreer.map((r) => ({ ...r, echeanceId: e.id })),
      });
    }
    for (const d of plan.aDeplacer) {
      await tx.relance.update({
        where: { id: d.id },
        data: { prevueLe: d.prevueLe, statut: "prevue", message: null },
      });
    }
    if (plan.aAnnuler.length > 0) {
      await tx.relance.updateMany({
        where: { id: { in: plan.aAnnuler } },
        data: { statut: "annulee" },
      });
    }
    return {
      ok: true,
      id: e.id,
      message: `Échéance « ${LIBELLES_STATUT_ECHEANCE[saisie.statut].toLowerCase()} » enregistrée.`,
    };
  });
}

export type BilanRelances = { dues: number; envoyees: number; echecs: number };

const contexteRelances = (requete?: ContexteAcces["requete"]): ContexteAcces => ({
  type: "systeme",
  libelle: ACTEUR_RELANCES,
  requete,
});

/**
 * Envoie les relances dues (prévues pour aujourd'hui ou avant) des échéances
 * encore ouvertes : courriel au client (échec consigné s'il n'a pas d'adresse),
 * tâche au collaborateur responsable (priorité haute le jour J). Une relance
 * par transaction : un échec n'arrête pas les autres. Idempotent : une
 * relance envoyée ne l'est plus.
 */
export async function envoyerRelancesDues(
  options: { requete?: ContexteAcces["requete"]; aujourdhui?: Date; limite?: number } = {},
): Promise<BilanRelances> {
  const ctx = contexteRelances(options.requete);
  const aujourdhui = options.aujourdhui ?? aujourdhuiUtc();
  const db = dbPour(ctx);
  const dues = await db.relance.findMany({
    where: {
      statut: "prevue",
      prevueLe: { lte: aujourdhui },
      echeance: {
        statut: { in: [...STATUTS_ECHEANCE_OUVERTS] },
        client: { statut: { not: "efface" } },
      },
    },
    select: {
      id: true,
      destinataire: true,
      joursAvant: true,
      prevueLe: true,
      statut: true,
      canal: true,
      echeance: {
        select: {
          id: true,
          libelle: true,
          type: true,
          date: true,
          responsableId: true,
          entiteId: true,
          entite: { select: { nom: true } },
          client: { select: { id: true, nom: true, email: true } },
        },
      },
    },
    orderBy: [{ prevueLe: "asc" }],
    take: options.limite ?? 200,
  });
  const bilan: BilanRelances = { dues: dues.length, envoyees: 0, echecs: 0 };
  for (const r of dues) {
    if (!relanceDue(r, aujourdhui)) continue;
    const e = r.echeance;
    try {
      await transactionPour(ctx, async (tx) => {
        if (r.destinataire === "client") {
          if (!e.client.email) {
            await tx.relance.update({
              where: { id: r.id },
              data: { statut: "echec", message: "Le client n'a pas d'adresse e-mail." },
            });
            bilan.echecs += 1;
            return;
          }
          const message = messageRelanceClient({
            libelle: e.libelle,
            date: e.date,
            type: e.type,
            clientNom: e.client.nom,
            entiteNom: e.entite.nom,
            joursAvant: r.joursAvant,
          });
          await courriel().envoyer({ a: e.client.email, ...message });
          await tx.relance.update({
            where: { id: r.id },
            data: { statut: "envoyee", envoyeeLe: new Date(), canal: "courriel" },
          });
        } else {
          const tache = await tx.tache.create({
            data: {
              clientId: e.client.id,
              entiteId: e.entiteId,
              titre: titreTacheRelance(
                { libelle: e.libelle, clientNom: e.client.nom },
                r.joursAvant,
              ),
              description: `Relance automatique de l'échéance du ${e.date.toISOString().slice(0, 10)}.`,
              echeance: e.date,
              priorite: r.joursAvant === 0 ? "haute" : "normale",
              responsableId: e.responsableId,
              relanceId: r.id,
            },
            select: { id: true },
          });
          await tx.relance.update({
            where: { id: r.id },
            data: { statut: "envoyee", envoyeeLe: new Date(), canal: "tache", message: tache.id },
          });
        }
        bilan.envoyees += 1;
      });
    } catch (erreur) {
      bilan.echecs += 1;
      const message = erreur instanceof Error ? erreur.message.slice(0, 500) : "Erreur inconnue";
      await db.relance
        .update({ where: { id: r.id }, data: { statut: "echec", message } })
        .catch(() => undefined);
    }
  }
  return bilan;
}

// ---------------------------------------------------------------------------
// Demandes de pièces
// ---------------------------------------------------------------------------

const INCLUSION_DEMANDE = {
  entite: { select: { code: true } },
  demandeePar: { select: { prenom: true, nom: true } },
  echeance: { select: { id: true, libelle: true, date: true } },
  document: { select: { id: true, nom: true, categorie: true } },
} satisfies Prisma.DemandePieceInclude;

export type DemandeChargee = Omit<
  Prisma.DemandePieceGetPayload<{ include: typeof INCLUSION_DEMANDE }>,
  "demandeePar"
> & { demandeePar: string };

/** Collecte de pièces d'un client : toutes les demandes des entités du collaborateur. */
export async function chargerDemandesClient(
  db: DbContextuel,
  clientId: string,
): Promise<DemandeChargee[]> {
  const lignes = await db.demandePiece.findMany({
    where: { clientId },
    include: INCLUSION_DEMANDE,
    orderBy: [{ statut: "asc" }, { demandeeLe: "desc" }],
  });
  return lignes.map((d) => ({ ...d, demandeePar: nomCollaborateur(d.demandeePar) }));
}

export async function demanderPiece(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieDemandePiece,
): Promise<Resultat> {
  if (!utilisateur.entites.includes(saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const client = await tx.client.findFirst({
      where: { id: saisie.clientId, statut: { not: "efface" } },
      select: { id: true },
    });
    if (!client) {
      return { ok: false, erreur: "Client introuvable." };
    }
    const entite = await tx.entite.findUniqueOrThrow({
      where: { code: saisie.entite },
      select: { id: true },
    });
    if (saisie.echeanceId) {
      const liee = await tx.echeance.count({
        where: { id: saisie.echeanceId, clientId: client.id },
      });
      if (liee === 0) {
        return { ok: false, erreur: "Échéance liée introuvable." };
      }
    }
    const cree = await tx.demandePiece.create({
      data: {
        clientId: client.id,
        entiteId: entite.id,
        echeanceId: saisie.echeanceId ?? null,
        libelle: saisie.libelle,
        categorieAttendue: saisie.categorieAttendue,
        attenduePour: saisie.attenduePour ?? null,
        demandeeParId: utilisateur.id,
      },
      select: { id: true },
    });
    return { ok: true, id: cree.id, message: "Pièce demandée." };
  });
}

/**
 * Traitement d'une demande : joindre un document du client (→ déposée),
 * valider, refuser avec commentaire (le document reste rattaché, à remplacer).
 */
export async function traiterDemande(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieTraitementDemande,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const d = await tx.demandePiece.findUnique({
      where: { id: saisie.demandeId },
      select: { id: true, statut: true, clientId: true, categorieAttendue: true },
    });
    if (!d) {
      return { ok: false, erreur: "Demande introuvable." };
    }
    const vers =
      saisie.action === "joindre" ? "deposee" : saisie.action === "valider" ? "validee" : "refusee";
    if (!transitionDemandeAutorisee(d.statut, vers)) {
      return {
        ok: false,
        erreur: `Une demande « ${LIBELLES_STATUT_DEMANDE[d.statut].toLowerCase()} » ne peut pas passer à « ${LIBELLES_STATUT_DEMANDE[vers].toLowerCase()} ».`,
      };
    }
    if (saisie.action === "joindre") {
      const document = await tx.document.findFirst({
        where: { id: saisie.documentId, clientId: d.clientId, supprimeLe: null },
        select: { id: true, categorie: true },
      });
      if (!document) {
        return { ok: false, erreur: "Document introuvable." };
      }
      if (!documentCompatible(d, document)) {
        return {
          ok: false,
          erreur: "La catégorie du document ne correspond pas à la pièce attendue.",
        };
      }
      const dejaLie = await tx.demandePiece.count({
        where: { documentId: document.id, id: { not: d.id } },
      });
      if (dejaLie > 0) {
        return { ok: false, erreur: "Ce document répond déjà à une autre demande." };
      }
      await tx.demandePiece.update({
        where: { id: d.id },
        data: {
          statut: "deposee",
          documentId: document.id,
          commentaireRefus: null,
          traiteeLe: null,
        },
      });
      return { ok: true, id: d.id, message: "Document joint à la demande." };
    }
    await tx.demandePiece.update({
      where: { id: d.id },
      data: {
        statut: vers,
        commentaireRefus: vers === "refusee" ? (saisie.commentaire ?? null) : null,
        traiteeLe: new Date(),
      },
    });
    return {
      ok: true,
      id: d.id,
      message: vers === "validee" ? "Pièce validée." : "Pièce refusée, le client est à relancer.",
    };
  });
}

export function statutEcheanceOuvert(statut: EcheanceStatut): boolean {
  return STATUTS_ECHEANCE_OUVERTS.includes(statut);
}
