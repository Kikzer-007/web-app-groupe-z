import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { dbPour, transactionPour, type DbContextuel } from "@/lib/db";
import { formaterDate } from "@/lib/format";
import {
  empreinteTexte,
  LIBELLES_CODE_CONSENTEMENT,
  MESSAGES_TRANSITION,
  transitionAutorisee,
  type SaisieNouveauConsentement,
  type SaisieRefus,
  type SaisieRevocation,
  type SaisieSignature,
} from "./regles";

/**
 * Consentements papier : création depuis la fiche, enregistrement du résultat
 * (signé, refusé, révoqué). Tout passe sous RLS (permission `consentement.gerer`
 * exigée par la politique d'écriture) ; chaque changement est journalisé par
 * trigger, et une activité résume l'événement dans l'historique de la fiche.
 */

export type ResultatConsentement = { ok: true; id: string } | { ok: false; erreur: string };

/** Textes en vigueur (toutes versions actives), pour l'état « à renouveler » et le choix du texte. */
export async function chargerTextesEnVigueur(db: DbContextuel) {
  return db.texteConsentement.findMany({
    where: { actif: true },
    select: { id: true, code: true, version: true, titre: true },
    orderBy: [{ code: "asc" }, { version: "desc" }],
  });
}

export async function creerConsentement(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieNouveauConsentement,
): Promise<ResultatConsentement> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const client = await tx.client.findUnique({
      where: { id: saisie.clientId },
      select: { id: true, statut: true },
    });
    if (!client || client.statut === "efface") {
      return { ok: false, erreur: "Client introuvable." };
    }
    const texte = await tx.texteConsentement.findFirst({
      where: { code: saisie.code, actif: true },
      orderBy: { version: "desc" },
      select: { id: true, version: true, contenu: true },
    });
    if (!texte) {
      return { ok: false, erreur: "Aucun texte en vigueur pour ce consentement." };
    }
    const enAttente = await tx.consentement.findFirst({
      where: { clientId: client.id, texte: { code: saisie.code }, statut: "a_signer" },
      select: { id: true },
    });
    if (enAttente) {
      return { ok: false, erreur: "Un consentement est déjà en attente de signature." };
    }
    const dejaSigne = await tx.consentement.findFirst({
      where: { clientId: client.id, texteId: texte.id, statut: "signe" },
      select: { id: true },
    });
    if (dejaSigne) {
      return { ok: false, erreur: "La version en vigueur de ce texte est déjà signée." };
    }
    const cree = await tx.consentement.create({
      data: {
        clientId: client.id,
        texteId: texte.id,
        statut: "a_signer",
        empreinteTexte: empreinteTexte(texte.contenu),
        enregistreParId: utilisateur.id,
      },
      select: { id: true },
    });
    // createMany : n'écrit pas la ligne en retour, l'historique reste alimenté même
    // si son module est désactivé (lecture fermée en base, migration modules_lecture).
    await tx.activite.createMany({
      data: {
        clientId: client.id,
        type: "note",
        titre: "Consentement à signer",
        contenu: `${LIBELLES_CODE_CONSENTEMENT[saisie.code]}, version ${texte.version} : PDF à imprimer et à faire signer.`,
        date: new Date(),
        auteurId: utilisateur.id,
      },
    });
    return { ok: true, id: cree.id };
  });
}

async function chargerPourTransition(
  tx: Parameters<Parameters<typeof transactionPour>[1]>[0],
  clientId: string,
  consentementId: string,
) {
  return tx.consentement.findFirst({
    where: { id: consentementId, clientId },
    select: {
      id: true,
      statut: true,
      texte: { select: { code: true, version: true } },
      client: { select: { statut: true } },
    },
  });
}

export async function enregistrerSignature(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieSignature,
): Promise<ResultatConsentement> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const c = await chargerPourTransition(tx, saisie.clientId, saisie.consentementId);
    if (!c || c.client.statut === "efface") {
      return { ok: false, erreur: "Consentement introuvable." };
    }
    if (!transitionAutorisee(c.statut, "signer")) {
      return { ok: false, erreur: MESSAGES_TRANSITION.signer };
    }
    await tx.consentement.update({
      where: { id: c.id },
      data: { statut: "signe", signeLe: saisie.signeLe, enregistreParId: utilisateur.id },
    });
    await tx.activite.createMany({
      data: {
        clientId: saisie.clientId,
        type: "note",
        titre: "Consentement signé",
        contenu: `${LIBELLES_CODE_CONSENTEMENT[c.texte.code]}, version ${c.texte.version}, signé le ${formaterDate(saisie.signeLe)}.`,
        date: new Date(),
        auteurId: utilisateur.id,
      },
    });
    return { ok: true, id: c.id };
  });
}

export async function enregistrerRefus(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieRefus,
): Promise<ResultatConsentement> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const c = await chargerPourTransition(tx, saisie.clientId, saisie.consentementId);
    if (!c || c.client.statut === "efface") {
      return { ok: false, erreur: "Consentement introuvable." };
    }
    if (!transitionAutorisee(c.statut, "refuser")) {
      return { ok: false, erreur: MESSAGES_TRANSITION.refuser };
    }
    await tx.consentement.update({
      where: { id: c.id },
      data: { statut: "refuse", refuseLe: saisie.refuseLe, enregistreParId: utilisateur.id },
    });
    await tx.activite.createMany({
      data: {
        clientId: saisie.clientId,
        type: "note",
        titre: "Consentement refusé",
        contenu: `${LIBELLES_CODE_CONSENTEMENT[c.texte.code]}, version ${c.texte.version}, refusé le ${formaterDate(saisie.refuseLe)}.`,
        date: new Date(),
        auteurId: utilisateur.id,
      },
    });
    return { ok: true, id: c.id };
  });
}

export async function revoquerConsentement(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieRevocation,
): Promise<ResultatConsentement> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const c = await chargerPourTransition(tx, saisie.clientId, saisie.consentementId);
    if (!c || c.client.statut === "efface") {
      return { ok: false, erreur: "Consentement introuvable." };
    }
    if (!transitionAutorisee(c.statut, "revoquer")) {
      return { ok: false, erreur: MESSAGES_TRANSITION.revoquer };
    }
    await tx.consentement.update({
      where: { id: c.id },
      data: {
        statut: "revoque",
        revoqueLe: saisie.revoqueLe,
        motifRevocation: saisie.motif,
        enregistreParId: utilisateur.id,
      },
    });
    await tx.activite.createMany({
      data: {
        clientId: saisie.clientId,
        type: "note",
        titre: "Consentement révoqué",
        contenu: `${LIBELLES_CODE_CONSENTEMENT[c.texte.code]}, version ${c.texte.version}, révoqué le ${formaterDate(saisie.revoqueLe)}. Motif : ${saisie.motif}`,
        date: new Date(),
        auteurId: utilisateur.id,
      },
    });
    return { ok: true, id: c.id };
  });
}

/**
 * Données du PDF imprimable, et marquage de la première impression. Le
 * contexte doit détenir `consentement.gerer` (politique d'écriture) ; la lecture
 * seule renvoie quand même le document, sans marquer.
 */
export async function chargerPourImpression(
  ctx: UtilisateurConnecte["contexte"],
  clientId: string,
  consentementId: string,
) {
  const db = dbPour(ctx);
  const consentement = await db.consentement.findFirst({
    where: { id: consentementId, clientId },
    include: {
      texte: { select: { code: true, version: true, titre: true, contenu: true, publieLe: true } },
      client: {
        select: {
          numeroGroupe: true,
          nom: true,
          type: true,
          ide: true,
          dateNaissance: true,
          adresseRue: true,
          adresseNumero: true,
          adresseComplement: true,
          npa: true,
          localite: true,
          pays: true,
          statut: true,
        },
      },
    },
  });
  if (!consentement || consentement.client.statut === "efface") {
    return null;
  }
  if (!consentement.imprimeLe && consentement.statut === "a_signer") {
    await db.consentement
      .update({ where: { id: consentement.id }, data: { imprimeLe: new Date() } })
      .catch(() => undefined);
  }
  return consentement;
}

export type ConsentementImprimable = NonNullable<Awaited<ReturnType<typeof chargerPourImpression>>>;
