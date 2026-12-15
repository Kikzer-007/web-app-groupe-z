import "server-only";
import { randomBytes } from "node:crypto";
import { env } from "@/env";
import { journaliserEvenement } from "@/lib/audit";
import { courriel } from "@/lib/courriel";
import { clientPourAdaptateurAuth, transactionPour, type ContexteAcces } from "@/lib/db";
import { INVITATION_DUREE_S, lienActivation } from "./compte-local-regles";
import { auth } from "./serveur";

/**
 * Invitation d'un compte local (FMS lot 0, étape 0.8, GU-3) : l'administrateur
 * envoie un lien valable 72 heures, qui mène à la page /activer où la personne
 * choisit son mot de passe. Le lien est un jeton de réinitialisation better-auth
 * (haché en base), consommé par `/reset-password`.
 *
 * `reinitialiser` retire en plus le mot de passe, la double authentification et
 * les sessions ouvertes (téléphone perdu, départ puis retour) : la personne
 * repart de l'invitation.
 */
export async function envoyerInvitation(
  contexte: ContexteAcces,
  utilisateurId: string,
  options: { reinitialiser?: boolean } = {},
): Promise<{ ok: true; expireLe: Date } | { ok: false; erreur: string }> {
  const expireLe = new Date(Date.now() + INVITATION_DUREE_S * 1000);
  // Lecture et marquage sous le contexte de l'administrateur : RLS décide.
  const fiche = await transactionPour(contexte, async (tx) => {
    const u = await tx.utilisateur.findUnique({
      where: { id: utilisateurId },
      select: { id: true, email: true, prenom: true, nom: true, methodeConnexion: true },
    });
    if (!u || u.methodeConnexion !== "local") {
      return null;
    }
    await tx.utilisateur.update({
      where: { id: u.id },
      data: { invitationExpireLe: expireLe },
    });
    return u;
  });
  if (!fiche) {
    return { ok: false, erreur: "Seul un compte local reçoit une invitation." };
  }
  const base = clientPourAdaptateurAuth();
  const motDePasse = await base.authAccount.count({
    where: { userId: fiche.id, providerId: "credential" },
  });
  if (motDePasse > 0 && !options.reinitialiser) {
    return {
      ok: false,
      erreur: "Ce compte est déjà activé : utilisez « Réinitialiser l'accès ».",
    };
  }
  await base.$transaction([
    base.authUser.upsert({
      where: { id: fiche.id },
      create: {
        id: fiche.id,
        email: fiche.email,
        name: `${fiche.prenom} ${fiche.nom}`.trim(),
        emailVerified: true,
      },
      update: { email: fiche.email },
    }),
    // Invitations précédentes, défis et appareils : tous retirés.
    base.authVerification.deleteMany({ where: { value: fiche.id } }),
    ...(options.reinitialiser
      ? [
          base.authAccount.deleteMany({ where: { userId: fiche.id, providerId: "credential" } }),
          base.authTwoFactor.deleteMany({ where: { userId: fiche.id } }),
          base.authUser.update({ where: { id: fiche.id }, data: { twoFactorEnabled: false } }),
          base.authSession.deleteMany({ where: { userId: fiche.id } }),
        ]
      : []),
  ]);
  const jeton = randomBytes(32).toString("base64url");
  const interne = await auth.$context;
  await interne.internalAdapter.createVerificationValue({
    identifier: `reset-password:${jeton}`,
    value: fiche.id,
    expiresAt: expireLe,
  });
  await courriel().envoyer({
    a: fiche.email,
    sujet: "Groupe Z : activez votre compte",
    texte: [
      `Bonjour ${fiche.prenom},`,
      "",
      "Un compte vous a été ouvert sur l'espace collaborateurs du Groupe Z.",
      `Pour l'activer, ouvrez ce lien et choisissez votre mot de passe (valable 72 heures) : ${lienActivation(env.APP_URL, jeton)}`,
      "",
      "Lors de votre première connexion, vous configurerez la double authentification avec une application comme Microsoft Authenticator.",
    ].join("\n"),
  });
  await journaliserEvenement(contexte, {
    action: "modification",
    ressource: "invitation_compte",
    ressourceId: fiche.id,
    details: {
      evenement: options.reinitialiser ? "acces_reinitialise" : "invitation_envoyee",
      expireLe: expireLe.toISOString(),
    },
  });
  return { ok: true, expireLe };
}
