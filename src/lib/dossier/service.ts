import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbContextuel, type DbTransaction } from "@/lib/db";
import {
  codeRubrique,
  type SaisieAffiliation,
  type SaisieDonneesEntreprise,
  type SaisiePiece,
  type SaisieRubrique,
} from "./regles";

/**
 * Dossier permanent sous RLS (évolution du 14.12.2026). Les numéros
 * d'entreprise, les affiliations et les pièces sont des données de la
 * fiduciaire : la base ne les montre qu'aux collaborateurs de cette entité et
 * n'en laisse l'écriture qu'à `dossier.gerer`. La liste des rubriques est un
 * référentiel lu par tous et tenu par `rubrique.gerer` (direction). Les
 * triggers journalisent chaque écriture.
 */

export type Resultat = { ok: true; message: string } | { ok: false; erreur: string };

const ENTITE = "fiduciaire" as const;

function horsEntite(utilisateur: UtilisateurConnecte): Resultat | null {
  return utilisateur.entites.includes(ENTITE)
    ? null
    : { ok: false, erreur: "Le dossier permanent est tenu par la fiduciaire." };
}

async function clientActif(tx: DbTransaction, clientId: string) {
  return tx.client.findFirst({
    where: { id: clientId, statut: { not: "efface" } },
    select: { id: true },
  });
}

async function entiteFiduciaire(tx: DbTransaction) {
  return tx.entite.findUniqueOrThrow({ where: { code: ENTITE }, select: { id: true } });
}

/** Tout l'onglet : numéros, affiliations, rubriques (actives et historiques) et pièces. */
export async function chargerDossierPermanent(db: DbContextuel, clientId: string) {
  const [donnees, affiliations, rubriques, pieces] = await Promise.all([
    db.donneesEntreprise.findUnique({
      where: { clientId },
      select: {
        numeroRc: true,
        numeroRee: true,
        caisseCompensation: true,
        numeroMembreAvs: true,
        communeTravail: true,
        updatedAt: true,
        modifiePar: { select: { prenom: true, nom: true } },
      },
    }),
    db.affiliationSociale.findMany({
      where: { clientId },
      select: {
        id: true,
        type: true,
        assureur: true,
        numeroAssureur: true,
        numeroClient: true,
        numeroContrat: true,
        tauxEmploye: true,
        tauxEmployeur: true,
        placement: true,
        lien: true,
        remarque: true,
      },
      orderBy: [{ type: "asc" }, { createdAt: "asc" }],
    }),
    chargerRubriques(db),
    db.piecePermanente.findMany({
      where: { clientId },
      select: {
        id: true,
        rubriqueId: true,
        statut: true,
        remarque: true,
        updatedAt: true,
        document: { select: { id: true, nom: true, supprimeLe: true } },
        modifiePar: { select: { prenom: true, nom: true } },
      },
    }),
  ]);
  return {
    donnees,
    affiliations: affiliations.map((a) => ({
      ...a,
      tauxEmploye: a.tauxEmploye === null ? null : a.tauxEmploye.toString(),
      tauxEmployeur: a.tauxEmployeur === null ? null : a.tauxEmployeur.toString(),
    })),
    rubriques,
    pieces,
  };
}

export type DossierPermanent = Awaited<ReturnType<typeof chargerDossierPermanent>>;
export type AffiliationChargee = DossierPermanent["affiliations"][number];
export type PieceChargee = DossierPermanent["pieces"][number];

/** Toutes les rubriques, dans l'ordre de la liste (actives puis désactivées). */
export async function chargerRubriques(db: DbContextuel) {
  return db.rubriquePermanente.findMany({
    select: {
      id: true,
      code: true,
      libelle: true,
      description: true,
      categorieDocument: true,
      ordre: true,
      active: true,
      _count: { select: { pieces: true } },
    },
    orderBy: [{ active: "desc" }, { ordre: "asc" }, { libelle: "asc" }],
  });
}

export type RubriqueChargee = Awaited<ReturnType<typeof chargerRubriques>>[number];

export async function enregistrerDonneesEntreprise(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieDonneesEntreprise,
): Promise<Resultat> {
  const refus = horsEntite(utilisateur);
  if (refus) {
    return refus;
  }
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    if (!(await clientActif(tx, saisie.clientId))) {
      return { ok: false, erreur: "Client introuvable." };
    }
    const entite = await entiteFiduciaire(tx);
    const valeurs = {
      numeroRc: saisie.numeroRc ?? null,
      numeroRee: saisie.numeroRee ?? null,
      caisseCompensation: saisie.caisseCompensation ?? null,
      numeroMembreAvs: saisie.numeroMembreAvs ?? null,
      communeTravail: saisie.communeTravail ?? null,
      modifieParId: utilisateur.id,
    };
    await tx.donneesEntreprise.upsert({
      where: { clientId: saisie.clientId },
      create: { clientId: saisie.clientId, entiteId: entite.id, ...valeurs },
      update: valeurs,
    });
    return { ok: true, message: "Numéros d'entreprise enregistrés." };
  });
}

export async function enregistrerAffiliation(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieAffiliation,
): Promise<Resultat> {
  const refus = horsEntite(utilisateur);
  if (refus) {
    return refus;
  }
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    if (!(await clientActif(tx, saisie.clientId))) {
      return { ok: false, erreur: "Client introuvable." };
    }
    const valeurs = {
      type: saisie.type,
      assureur: saisie.assureur,
      numeroAssureur: saisie.numeroAssureur ?? null,
      numeroClient: saisie.numeroClient ?? null,
      numeroContrat: saisie.numeroContrat ?? null,
      tauxEmploye: saisie.tauxEmploye ?? null,
      tauxEmployeur: saisie.tauxEmployeur ?? null,
      placement: saisie.placement,
      lien: saisie.lien ?? null,
      remarque: saisie.remarque ?? null,
      modifieParId: utilisateur.id,
    };
    if (saisie.id) {
      const { count } = await tx.affiliationSociale.updateMany({
        where: { id: saisie.id, clientId: saisie.clientId },
        data: valeurs,
      });
      return count === 1
        ? { ok: true, message: "Affiliation modifiée." }
        : { ok: false, erreur: "Affiliation introuvable." };
    }
    const entite = await entiteFiduciaire(tx);
    await tx.affiliationSociale.create({
      data: { clientId: saisie.clientId, entiteId: entite.id, ...valeurs },
    });
    return { ok: true, message: "Affiliation ajoutée." };
  });
}

export async function supprimerAffiliation(
  utilisateur: UtilisateurConnecte,
  saisie: { clientId: string; id: string },
): Promise<Resultat> {
  const refus = horsEntite(utilisateur);
  if (refus) {
    return refus;
  }
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const { count } = await tx.affiliationSociale.deleteMany({
      where: { id: saisie.id, clientId: saisie.clientId },
    });
    return count === 1
      ? { ok: true, message: "Affiliation supprimée." }
      : { ok: false, erreur: "Affiliation introuvable." };
  });
}

/**
 * État d'une pièce : « à vérifier » efface la ligne ; les autres états la
 * créent ou la mettent à jour. Un document rattaché doit appartenir au client
 * et être visible par le collaborateur (RLS des documents).
 */
export async function enregistrerPiece(
  utilisateur: UtilisateurConnecte,
  saisie: SaisiePiece,
): Promise<Resultat> {
  const refus = horsEntite(utilisateur);
  if (refus) {
    return refus;
  }
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    if (!(await clientActif(tx, saisie.clientId))) {
      return { ok: false, erreur: "Client introuvable." };
    }
    const rubrique = await tx.rubriquePermanente.findUnique({
      where: { id: saisie.rubriqueId },
      select: { id: true },
    });
    if (!rubrique) {
      return { ok: false, erreur: "Rubrique introuvable." };
    }
    if (saisie.etat === "a_verifier") {
      await tx.piecePermanente.deleteMany({
        where: { clientId: saisie.clientId, rubriqueId: rubrique.id },
      });
      return { ok: true, message: "Pièce remise « à vérifier »." };
    }
    if (saisie.documentId) {
      const document = await tx.document.count({
        where: { id: saisie.documentId, clientId: saisie.clientId, supprimeLe: null },
      });
      if (document === 0) {
        return { ok: false, erreur: "Document introuvable sur cette fiche." };
      }
    }
    const entite = await entiteFiduciaire(tx);
    const valeurs = {
      statut: saisie.etat,
      documentId: saisie.documentId ?? null,
      remarque: saisie.remarque ?? null,
      modifieParId: utilisateur.id,
    };
    await tx.piecePermanente.upsert({
      where: { clientId_rubriqueId: { clientId: saisie.clientId, rubriqueId: rubrique.id } },
      create: {
        clientId: saisie.clientId,
        rubriqueId: rubrique.id,
        entiteId: entite.id,
        ...valeurs,
      },
      update: valeurs,
    });
    return { ok: true, message: "Pièce mise à jour." };
  });
}

/** Création ou modification d'une rubrique (direction). Le code reste celui de la création. */
export async function enregistrerRubrique(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieRubrique,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const valeurs = {
      libelle: saisie.libelle,
      description: saisie.description ?? null,
      categorieDocument: saisie.categorieDocument,
      ordre: saisie.ordre,
      active: saisie.active,
    };
    const homonyme = await tx.rubriquePermanente.findFirst({
      where: {
        libelle: { equals: saisie.libelle, mode: "insensitive" },
        ...(saisie.id ? { id: { not: saisie.id } } : {}),
      },
      select: { id: true },
    });
    if (homonyme) {
      return { ok: false, erreur: "Une rubrique porte déjà ce libellé." };
    }
    if (saisie.id) {
      const { count } = await tx.rubriquePermanente.updateMany({
        where: { id: saisie.id },
        data: valeurs,
      });
      return count === 1
        ? { ok: true, message: "Rubrique modifiée." }
        : { ok: false, erreur: "Rubrique introuvable." };
    }
    const codes = await tx.rubriquePermanente.findMany({ select: { code: true } });
    await tx.rubriquePermanente.create({
      data: { code: codeRubrique(saisie.libelle, new Set(codes.map((c) => c.code))), ...valeurs },
    });
    return { ok: true, message: "Rubrique ajoutée." };
  });
}
