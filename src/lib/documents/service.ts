import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { PERMISSION_PAR_SENSIBILITE } from "@/lib/authz/permissions";
import { LIBELLES_SENSIBILITE } from "@/lib/clients/referentiels";
import { transactionPour, type DbContextuel } from "@/lib/db";
import {
  cleStockage,
  verifierFichier,
  type FichierRecu,
  type SaisieDepot,
  type SaisieSuppression,
} from "./regles";
import { stockageDocuments, type Stockage } from "./stockage";

/**
 * Documents d'un client sous RLS : la politique de lecture exige l'accès à
 * l'entité du document et, pour une sensibilité autre que « normale », la
 * permission `sensibilite.<x>.lire` ; l'insertion exige en plus
 * `document.ecrire`. Les triggers journalisent chaque écriture ; chaque
 * téléchargement est journalisé par la route (`ressource: "document"`).
 *
 * Le fichier est écrit dans le stockage à l'intérieur de la transaction qui
 * crée la ligne : un dépôt refusé par la base ne laisse aucun fichier, et un
 * stockage indisponible ne laisse aucune ligne.
 */

export type ResultatDocument = { ok: true; id: string } | { ok: false; erreur: string };

function entiteAutorisee(utilisateur: UtilisateurConnecte, code: EntiteCode | undefined) {
  return code === undefined || utilisateur.entites.includes(code);
}

export function empreinteSha256(octets: Uint8Array): string {
  return createHash("sha256").update(octets).digest("hex");
}

export async function deposerDocument(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieDepot,
  fichier: FichierRecu,
  stockage: Stockage = stockageDocuments(),
): Promise<ResultatDocument> {
  if (!entiteAutorisee(utilisateur, saisie.entite)) {
    return { ok: false, erreur: "Vous n'avez pas accès à cette entité." };
  }
  const permission = PERMISSION_PAR_SENSIBILITE[saisie.sensibilite];
  if (permission && !utilisateur.permissions.includes(permission)) {
    return {
      ok: false,
      erreur: `Vous n'avez pas la permission de déposer un document de sensibilité « ${LIBELLES_SENSIBILITE[saisie.sensibilite]} ».`,
    };
  }
  const verification = verifierFichier(fichier);
  if (!verification.ok) {
    return verification;
  }
  const sha256 = empreinteSha256(fichier.octets);

  return transactionPour(
    utilisateur.contexte,
    async (tx) => {
      const client = await tx.client.findUnique({
        where: { id: saisie.clientId },
        select: { id: true, statut: true },
      });
      if (!client || client.statut === "efface") {
        return { ok: false, erreur: "Client introuvable." };
      }
      const entite = saisie.entite
        ? await tx.entite.findUnique({ where: { code: saisie.entite }, select: { id: true } })
        : null;
      let consentementId: string | undefined;
      if (saisie.consentementId) {
        const consentement = await tx.consentement.findFirst({
          where: { id: saisie.consentementId, clientId: client.id },
          select: { id: true, document: { select: { supprimeLe: true } } },
        });
        if (!consentement) {
          return { ok: false, erreur: "Consentement introuvable." };
        }
        if (consentement.document && consentement.document.supprimeLe === null) {
          return { ok: false, erreur: "Ce consentement a déjà un scan rattaché." };
        }
        consentementId = consentement.id;
      }
      const id = randomUUID();
      const cle = cleStockage(client.id, id);
      await tx.document.create({
        data: {
          id,
          clientId: client.id,
          entiteId: entite?.id ?? null,
          nom: verification.nom,
          categorie: saisie.categorie,
          sensibilite: saisie.sensibilite,
          mimeType: verification.mimeType,
          taille: fichier.octets.byteLength,
          sha256,
          cleStockage: cle,
          deposeParId: utilisateur.id,
        },
        select: { id: true },
      });
      if (consentementId) {
        await tx.consentement.update({ where: { id: consentementId }, data: { documentId: id } });
      }
      await stockage.deposer(cle, fichier.octets, verification.mimeType);
      return { ok: true, id };
    },
    { timeoutMs: 60_000 },
  );
}

/** Liste des documents visibles d'un client (RLS : entité + sensibilité), les supprimés exclus. */
export async function chargerDocumentsClient(db: DbContextuel, clientId: string) {
  return db.document.findMany({
    where: { clientId, supprimeLe: null },
    select: {
      id: true,
      nom: true,
      categorie: true,
      sensibilite: true,
      mimeType: true,
      taille: true,
      createdAt: true,
      entite: { select: { code: true } },
      deposePar: { select: { prenom: true, nom: true } },
      consentement: { select: { id: true, texte: { select: { code: true, version: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export type DocumentListe = Awaited<ReturnType<typeof chargerDocumentsClient>>[number] & {
  /** RLS : l'utilisateur d'une autre entité n'est pas visible. */
  deposePar: { prenom: string; nom: string } | null;
};

/** Consentements du client sans scan rattaché (pour le dépôt en catégorie « Consentement »). */
export async function chargerConsentementsSansScan(db: DbContextuel, clientId: string) {
  const consentements = await db.consentement.findMany({
    where: { clientId, statut: { not: "a_signer" } },
    select: {
      id: true,
      statut: true,
      texte: { select: { code: true, version: true } },
      document: { select: { supprimeLe: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return consentements
    .filter((c) => !c.document || c.document.supprimeLe !== null)
    .map((c) => ({ id: c.id, statut: c.statut, texte: c.texte }));
}

/** Métadonnées d'un document pour le téléchargement ; `null` si invisible ou supprimé. */
export async function chargerDocumentPourLecture(db: DbContextuel, documentId: string) {
  return db.document.findFirst({
    where: { id: documentId, supprimeLe: null },
    select: {
      id: true,
      clientId: true,
      entiteId: true,
      nom: true,
      mimeType: true,
      taille: true,
      sha256: true,
      cleStockage: true,
    },
  });
}

/**
 * Suppression logique (`supprime_le`) : le fichier reste dans le stockage
 * jusqu'à la purge nLPD ou l'échéance de conservation. Le scan d'un
 * consentement est détaché.
 */
export async function supprimerDocument(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieSuppression,
): Promise<ResultatDocument> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const document = await tx.document.findFirst({
      where: { id: saisie.documentId, clientId: saisie.clientId, supprimeLe: null },
      select: { id: true },
    });
    if (!document) {
      return { ok: false, erreur: "Document introuvable." };
    }
    await tx.consentement.updateMany({
      where: { documentId: document.id },
      data: { documentId: null },
    });
    await tx.document.update({ where: { id: document.id }, data: { supprimeLe: new Date() } });
    return { ok: true, id: document.id };
  });
}
