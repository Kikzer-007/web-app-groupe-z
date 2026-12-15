"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { env } from "@/env";
import {
  MESSAGES_REFUS_MOT_DE_PASSE,
  methodePourEmail,
  secretDeUriTotp,
  type RefusMotDePasse,
} from "./compte-local-regles";
import { auth } from "./serveur";
import { getSession } from "./session";

/**
 * Server Actions du compte local (FMS lot 0, étape 0.8, GU-3) : connexion par
 * mot de passe, code de double authentification, mot de passe oublié,
 * activation, configuration de la double authentification et changement de
 * mot de passe. Les règles (verrouillage, mots de passe compromis, journal,
 * une seule méthode par compte) vivent dans src/lib/auth/serveur.ts et
 * s'appliquent aussi aux appels directs de /api/auth.
 */

const texte = (max: number) => z.string().max(max).default("");

function codeErreur(erreur: unknown): string | null {
  return erreur instanceof APIError ? (erreur.body?.code ?? null) : null;
}

function vers(chemin: string, parametres: Record<string, string>): never {
  redirect(`${chemin}?${new URLSearchParams(parametres).toString()}`);
}

const schemaConnexion = z.object({
  email: z.string().trim().toLowerCase().max(200).default(""),
  motDePasse: texte(200),
});

export async function connexionLocale(formData: FormData): Promise<void> {
  const { email, motDePasse } = schemaConnexion.parse(Object.fromEntries(formData));
  if (!z.email().safeParse(email).success || motDePasse.length === 0) {
    vers("/connexion", { erreur: "identifiants" });
  }
  if (methodePourEmail(email, env.AUTH_DOMAINES_MICROSOFT) === "microsoft") {
    vers("/connexion", { erreur: "microsoft" });
  }
  let doubleAuthentification = false;
  try {
    const reponse = await auth.api.signInEmail({
      headers: await headers(),
      body: { email, password: motDePasse, rememberMe: false },
    });
    doubleAuthentification = "twoFactorRedirect" in reponse && reponse.twoFactorRedirect === true;
  } catch (erreur) {
    vers("/connexion", { erreur: codeErreur(erreur) === "VERROUILLE" ? "verrou" : "identifiants" });
  }
  redirect(doubleAuthentification ? "/connexion/code" : "/");
}

const schemaCode = z.object({
  code: z
    .string()
    .max(40)
    .default("")
    .transform((v) => v.replace(/\s+/g, "")),
  secours: z.string().optional(),
});

export async function verifierCode(formData: FormData): Promise<void> {
  const { code, secours } = schemaCode.parse(Object.fromEntries(formData));
  const parametres: Record<string, string> = secours ? { secours: "1" } : {};
  if (code.length === 0) {
    vers("/connexion/code", { ...parametres, erreur: "code" });
  }
  try {
    const entetes = await headers();
    if (secours) {
      await auth.api.verifyBackupCode({ headers: entetes, body: { code } });
    } else {
      await auth.api.verifyTOTP({ headers: entetes, body: { code } });
    }
  } catch (erreur) {
    const c = codeErreur(erreur);
    if (c === "INVALID_TWO_FACTOR_COOKIE" || c === "TWO_FACTOR_NOT_ENABLED") {
      vers("/connexion", { erreur: "expire" });
    }
    vers("/connexion/code", {
      ...parametres,
      erreur:
        c === "ACCOUNT_TEMPORARILY_LOCKED" || c === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE"
          ? "verrou"
          : "code",
    });
  }
  redirect("/");
}

export async function demanderReinitialisation(formData: FormData): Promise<void> {
  const email = z.string().trim().toLowerCase().max(200).catch("").parse(formData.get("email"));
  if (z.email().safeParse(email).success) {
    // Réponse identique que l'adresse existe ou non ; l'envoi n'a lieu que pour
    // un compte local actif (src/lib/auth/serveur.ts, sendResetPassword).
    await auth.api
      .requestPasswordReset({ headers: await headers(), body: { email } })
      .catch(() => undefined);
  }
  vers("/connexion/mot-de-passe-oublie", { envoye: "1" });
}

const schemaActivation = z.object({
  jeton: z.string().trim().min(10).max(200),
  motDePasse: texte(200),
  confirmation: texte(200),
  reinitialisation: z.string().optional(),
});

export async function definirMotDePasse(formData: FormData): Promise<void> {
  const lu = schemaActivation.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    vers("/activer", { erreur: "lien" });
  }
  const { jeton, motDePasse, confirmation, reinitialisation } = lu.data;
  const retour = { jeton, ...(reinitialisation ? { reinitialisation: "1" } : {}) };
  if (motDePasse !== confirmation) {
    vers("/activer", { ...retour, erreur: "differents" });
  }
  try {
    await auth.api.resetPassword({
      headers: await headers(),
      body: { token: jeton, newPassword: motDePasse },
    });
  } catch (erreur) {
    const refus = refusDeCode(codeErreur(erreur));
    if (codeErreur(erreur) === "INVALID_TOKEN") {
      vers("/activer", { erreur: "lien" });
    }
    vers("/activer", { ...retour, erreur: refus ?? "echec" });
  }
  vers("/connexion", { message: "mot-de-passe-defini" });
}

function refusDeCode(code: string | null): RefusMotDePasse | null {
  const refus = code?.startsWith("MOT_DE_PASSE_") ? code.slice(13).toLowerCase() : null;
  return refus && refus in MESSAGES_REFUS_MOT_DE_PASSE ? (refus as RefusMotDePasse) : null;
}

/** État du formulaire de configuration de la double authentification. */
export type EtatDoubleAuthentification = {
  etape: "mot_de_passe" | "code";
  uri?: string;
  secret?: string;
  codesSecours?: string[];
  erreur?: string;
};

/**
 * Configuration de la double authentification, en deux temps : le mot de
 * passe génère le secret TOTP et les codes de secours, puis un premier code
 * de l'application confirme. Seule une session de compte local sans double
 * authentification y a accès.
 */
export async function configurerDoubleAuthentification(
  precedent: EtatDoubleAuthentification,
  formData: FormData,
): Promise<EtatDoubleAuthentification> {
  const utilisateur = await getSession();
  if (!utilisateur?.doubleAuthentificationAConfigurer) {
    redirect("/");
  }
  const entetes = await headers();
  if (formData.get("etape") === "code") {
    const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
    try {
      await auth.api.verifyTOTP({ headers: entetes, body: { code } });
    } catch (erreur) {
      return {
        ...precedent,
        erreur:
          codeErreur(erreur) === "ACCOUNT_TEMPORARILY_LOCKED"
            ? "Trop d'essais : réessayez dans quinze minutes."
            : "Code incorrect. Saisissez le code à six chiffres affiché par l'application.",
      };
    }
    redirect("/?message=" + encodeURIComponent("Double authentification activée."));
  }
  const motDePasse = String(formData.get("motDePasse") ?? "");
  try {
    const reponse = await auth.api.enableTwoFactor({
      headers: entetes,
      body: { password: motDePasse, issuer: "Groupe Z" },
    });
    const uri = "totpURI" in reponse ? reponse.totpURI : undefined;
    const codesSecours = "backupCodes" in reponse ? reponse.backupCodes : undefined;
    if (!uri || !codesSecours) {
      return { etape: "mot_de_passe", erreur: "La configuration a échoué. Réessayez." };
    }
    return { etape: "code", uri, secret: secretDeUriTotp(uri) ?? undefined, codesSecours };
  } catch (erreur) {
    return {
      etape: "mot_de_passe",
      erreur:
        codeErreur(erreur) === "INVALID_PASSWORD"
          ? "Mot de passe incorrect."
          : "La configuration a échoué. Réessayez.",
    };
  }
}

const schemaChangement = z.object({
  actuel: texte(200),
  nouveau: texte(200),
  confirmation: texte(200),
});

export async function changerMotDePasse(formData: FormData): Promise<void> {
  const utilisateur = await getSession();
  if (!utilisateur || utilisateur.methodeConnexion !== "local") {
    redirect("/compte");
  }
  const { actuel, nouveau, confirmation } = schemaChangement.parse(Object.fromEntries(formData));
  if (nouveau !== confirmation) {
    vers("/compte", { erreur: "differents" });
  }
  try {
    await auth.api.changePassword({
      headers: await headers(),
      body: { currentPassword: actuel, newPassword: nouveau, revokeOtherSessions: true },
    });
  } catch (erreur) {
    const c = codeErreur(erreur);
    vers("/compte", { erreur: c === "INVALID_PASSWORD" ? "actuel" : (refusDeCode(c) ?? "echec") });
  }
  vers("/compte", { message: "modifie" });
}
