"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/env";
import { methodePourEmail } from "@/lib/auth/compte-local-regles";
import { envoyerInvitation } from "@/lib/auth/invitation";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";

/**
 * Création d'un compte à l'avance (FMS lot 0, étape 0.5, écran 5) : la fiche
 * est reprise à la première connexion Microsoft de la même adresse (hook
 * `user.create.before`). Permission `utilisateur.gerer` ; journalisée par
 * trigger. Étape 0.8 (GU-6) : une adresse hors des domaines du tenant reçoit
 * un compte local et une invitation par e-mail.
 */

function retour(
  cle: "message" | "erreur",
  texte: string,
  chemin = "/administration/utilisateurs",
): never {
  revalidatePath("/administration/utilisateurs");
  revalidatePath("/administration/acces");
  redirect(`${chemin}?${cle}=${encodeURIComponent(texte)}`);
}

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide.").max(200),
  prenom: z.string().trim().min(1, "Prénom obligatoire.").max(100),
  nom: z.string().trim().min(1, "Nom obligatoire.").max(100),
  actif: z.string().optional(),
});

export async function creerCompte(formData: FormData): Promise<void> {
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  const roles = [...new Set(formData.getAll("roles").map(String))];
  // ADM-11 : pas de compte créé sans rôle (il ne pourrait rien ouvrir).
  if (roles.length === 0) {
    retour("erreur", "Choisissez au moins un rôle : sans rôle, le compte ne peut rien ouvrir.");
  }
  const methode = methodePourEmail(saisie.email, env.AUTH_DOMAINES_MICROSOFT);
  let resultat: { id: string } | string = "L'enregistrement a échoué.";
  let invitation = false;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ contexte, utilisateur }) => {
      resultat = await transactionPour(contexte, async (tx) => {
        if (
          await tx.utilisateur.findUnique({ where: { email: saisie.email }, select: { id: true } })
        ) {
          return "Un compte existe déjà avec cette adresse.";
        }
        const lignes = await tx.role.findMany({
          where: { code: { in: roles }, actif: true },
          select: { id: true },
        });
        if (lignes.length !== roles.length) {
          return "Rôle inconnu ou désactivé.";
        }
        return tx.utilisateur.create({
          data: {
            email: saisie.email,
            prenom: saisie.prenom,
            nom: saisie.nom,
            actif: saisie.actif === "on",
            methodeConnexion: methode,
            roles: {
              create: lignes.map((r) => ({
                roleId: r.id,
                attribueParId: utilisateur.id,
                motif: "Compte créé à l'avance",
              })),
            },
          },
          select: { id: true },
        });
      }).catch(() => "L'enregistrement a échoué.");
      if (typeof resultat !== "string" && methode === "local") {
        invitation = (await envoyerInvitation(contexte, resultat.id).catch(() => ({ ok: false })))
          .ok;
      }
    },
    "/administration/utilisateurs",
  );
  const r = resultat as { id: string } | string;
  if (typeof r === "string") {
    retour("erreur", r);
  }
  const nom = `${saisie.prenom} ${saisie.nom}`;
  const etat = saisie.actif === "on" ? "actif" : "à activer";
  retour(
    "message",
    methode === "microsoft"
      ? `Compte créé pour ${nom} (${etat}) : il sera repris à sa première connexion Microsoft.`
      : invitation
        ? `Compte local créé pour ${nom} (${etat}) : une invitation valable 72 heures a été envoyée.`
        : `Compte local créé pour ${nom} (${etat}), mais l'invitation n'a pas pu partir : renvoyez-la depuis la fiche.`,
    `/administration/utilisateurs/${r.id}`,
  );
}
