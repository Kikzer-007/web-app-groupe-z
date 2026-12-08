"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { journaliserEvenement } from "@/lib/audit";
import { auth, FOURNISSEUR_SSO } from "./serveur";
import { getSession } from "./session";

/** Démarre le flux OIDC (code + PKCE) vers le fournisseur SSO. */
export async function demarrerConnexion(): Promise<void> {
  let url: string | undefined;
  try {
    const reponse = await auth.api.signInSocial({
      headers: await headers(),
      body: { provider: FOURNISSEUR_SSO, callbackURL: "/", errorCallbackURL: "/connexion/erreur" },
    });
    url = reponse.url;
  } catch (erreur) {
    if (erreur instanceof APIError) {
      redirect(
        `/connexion/erreur?error=${encodeURIComponent(erreur.body?.code ?? "indisponible")}`,
      );
    }
    throw erreur;
  }
  if (!url) {
    redirect("/connexion/erreur?error=indisponible");
  }
  redirect(url);
}

/** Termine la session et journalise la déconnexion. */
export async function deconnexion(): Promise<void> {
  const utilisateur = await getSession();
  const entetes = await headers();
  if (utilisateur) {
    await journaliserEvenement(utilisateur.contexte, {
      action: "deconnexion",
      ressource: "sso",
      ressourceId: utilisateur.sessionId,
    });
  }
  await auth.api.signOut({ headers: entetes }).catch(() => undefined);
  redirect("/connexion");
}
