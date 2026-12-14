import "server-only";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type DbContextuel, type DbTransaction } from "@/lib/db";
import { entitesGerables, type SaisieAcces } from "./regles";

/**
 * Accès en ligne sous RLS (évolution du 14.12.2026). Un accès client est une
 * donnée d'entité : lu par l'entité, écrit par le responsable du mandat
 * (conseiller principal) ou par `acces.gerer`. Un accès du groupe (sans
 * client) est réservé à `acces.interne`. Aucun mot de passe n'est stocké.
 */

export type Resultat = { ok: true; message: string } | { ok: false; erreur: string };

const SELECTION = {
  id: true,
  categorie: true,
  libelle: true,
  identifiant: true,
  urlSite: true,
  urlCoffre: true,
  remarque: true,
  updatedAt: true,
  entite: { select: { code: true } },
  affiliation: { select: { id: true, type: true, assureur: true } },
  modifiePar: { select: { prenom: true, nom: true } },
} as const;

export async function chargerAccesClient(db: DbContextuel, clientId: string) {
  return db.acces.findMany({
    where: { clientId },
    select: SELECTION,
    orderBy: [{ categorie: "asc" }, { libelle: "asc" }],
  });
}

export async function chargerAccesGroupe(db: DbContextuel) {
  return db.acces.findMany({
    where: { clientId: null },
    select: SELECTION,
    orderBy: [{ categorie: "asc" }, { libelle: "asc" }],
  });
}

export type AccesCharge = Awaited<ReturnType<typeof chargerAccesClient>>[number];

/** Entités du client où le collaborateur est conseiller principal (responsable du mandat). */
async function principalDans(
  db: DbTransaction,
  utilisateurId: string,
  clientId: string,
): Promise<EntiteCode[]> {
  const lignes = await db.affectation.findMany({
    where: { utilisateurId, clientId, role: "conseiller_principal" },
    select: { entite: { select: { code: true } } },
  });
  return lignes.map((l) => l.entite.code);
}

/** Entités où l'utilisateur peut ajouter ou modifier les accès de ce client. */
export async function entitesGerablesPour(
  utilisateur: UtilisateurConnecte,
  clientId: string,
): Promise<EntiteCode[]> {
  const principal = await transactionPour(utilisateur.contexte, (tx) =>
    principalDans(tx, utilisateur.id, clientId),
  );
  return entitesGerables(utilisateur, principal);
}

export async function enregistrerAcces(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieAcces,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    let entiteId: string | null = null;
    if (saisie.clientId) {
      if (!saisie.entite) {
        return { ok: false, erreur: "Choisissez l'entité qui utilise cet accès." };
      }
      const client = await tx.client.findFirst({
        where: { id: saisie.clientId, statut: { not: "efface" } },
        select: { id: true },
      });
      if (!client) {
        return { ok: false, erreur: "Client introuvable." };
      }
      const gerables = entitesGerables(
        utilisateur,
        await principalDans(tx, utilisateur.id, client.id),
      );
      if (!gerables.includes(saisie.entite)) {
        return {
          ok: false,
          erreur: "Seul le responsable du mandat (ou la direction) gère les accès de ce client.",
        };
      }
      if (saisie.affiliationId) {
        const liee = await tx.affiliationSociale.count({
          where: { id: saisie.affiliationId, clientId: client.id },
        });
        if (liee === 0) {
          return { ok: false, erreur: "Assurance liée introuvable sur cette fiche." };
        }
      }
    } else if (saisie.affiliationId) {
      return { ok: false, erreur: "Un accès du groupe ne se lie pas à une assurance." };
    }
    if (saisie.entite) {
      entiteId = (
        await tx.entite.findUniqueOrThrow({ where: { code: saisie.entite }, select: { id: true } })
      ).id;
    }
    const valeurs = {
      entiteId,
      categorie: saisie.categorie,
      libelle: saisie.libelle,
      identifiant: saisie.identifiant ?? null,
      urlSite: saisie.urlSite ?? null,
      urlCoffre: saisie.urlCoffre ?? null,
      affiliationId: saisie.affiliationId ?? null,
      remarque: saisie.remarque ?? null,
      modifieParId: utilisateur.id,
    };
    if (saisie.id) {
      const { count } = await tx.acces.updateMany({
        where: { id: saisie.id, clientId: saisie.clientId ?? null },
        data: valeurs,
      });
      return count === 1
        ? { ok: true, message: "Accès modifié." }
        : { ok: false, erreur: "Accès introuvable." };
    }
    await tx.acces.create({ data: { clientId: saisie.clientId ?? null, ...valeurs } });
    return { ok: true, message: "Accès ajouté." };
  });
}

export async function supprimerAcces(
  utilisateur: UtilisateurConnecte,
  saisie: { id: string; clientId?: string | undefined },
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const { count } = await tx.acces.deleteMany({
      where: { id: saisie.id, clientId: saisie.clientId ?? null },
    });
    return count === 1
      ? { ok: true, message: "Accès supprimé." }
      : { ok: false, erreur: "Accès introuvable ou non modifiable." };
  });
}
