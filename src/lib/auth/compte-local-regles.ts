/**
 * Règles pures du compte local (FMS lot 0, étape 0.8, GU-3 et GU-6), sans
 * dépendance serveur : testées dans tests/unit/compte-local.test.ts.
 */

import type { MethodeConnexion } from "@/generated/prisma/enums";

export const MOT_DE_PASSE_MIN = 12;
export const MOT_DE_PASSE_MAX = 128;
/** Validité d'une invitation (lien d'activation) : 72 heures. */
export const INVITATION_DUREE_S = 72 * 60 * 60;
/** Validité d'un lien « mot de passe oublié » : 1 heure. */
export const REINITIALISATION_DUREE_S = 60 * 60;
/** Verrouillage : 5 échecs par mot de passe en 15 minutes pour une adresse. */
export const VERROU_ECHECS = 5;
export const VERROU_FENETRE_MS = 15 * 60 * 1000;

/** Domaine d'une adresse, en minuscules (`""` si l'adresse n'en a pas). */
export function domaineDe(email: string): string {
  const i = email.lastIndexOf("@");
  return i < 0
    ? ""
    : email
        .slice(i + 1)
        .trim()
        .toLowerCase();
}

/**
 * Méthode de connexion d'une nouvelle adresse (GU-6) : Microsoft pour les
 * domaines du tenant, compte local pour les autres. Sans domaine configuré,
 * tout reste Microsoft (comportement d'avant l'étape 0.8).
 */
export function methodePourEmail(
  email: string,
  domainesMicrosoft: readonly string[],
): MethodeConnexion {
  if (domainesMicrosoft.length === 0) {
    return "microsoft";
  }
  return domainesMicrosoft.includes(domaineDe(email)) ? "microsoft" : "local";
}

export type RefusMotDePasse = "court" | "long" | "vide" | "compromis";

/** Refus d'un mot de passe hors règles de forme, sinon `null`. */
export function refusFormeMotDePasse(motDePasse: string): RefusMotDePasse | null {
  if (motDePasse.length < MOT_DE_PASSE_MIN) {
    return "court";
  }
  if (motDePasse.length > MOT_DE_PASSE_MAX) {
    return "long";
  }
  if (motDePasse.trim().length === 0) {
    return "vide";
  }
  return null;
}

export const MESSAGES_REFUS_MOT_DE_PASSE: Record<RefusMotDePasse, string> = {
  court: `Le mot de passe doit compter au moins ${MOT_DE_PASSE_MIN} caractères.`,
  long: `Le mot de passe ne doit pas dépasser ${MOT_DE_PASSE_MAX} caractères.`,
  vide: "Le mot de passe ne peut pas être fait que d'espaces.",
  compromis: "Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.",
};

/** Empreinte SHA-1 en majuscules découpée pour l'API « range » (k-anonymat). */
export function decouperEmpreinte(sha1Hex: string): { prefixe: string; suffixe: string } {
  const h = sha1Hex.toUpperCase();
  return { prefixe: h.slice(0, 5), suffixe: h.slice(5) };
}

/** Le suffixe figure-t-il (avec un compte > 0) dans la réponse de l'API « range » ? */
export function suffixeTrouve(reponse: string, suffixe: string): boolean {
  return reponse.split(/\r?\n/).some((ligne) => {
    const [s, n] = ligne.trim().split(":");
    return s?.toUpperCase() === suffixe && Number(n) > 0;
  });
}

/** Lien d'activation ou de réinitialisation, ouvert sur la page /activer. */
export function lienActivation(appUrl: string, jeton: string, reinitialisation = false): string {
  const url = new URL("/activer", appUrl);
  url.searchParams.set("jeton", jeton);
  if (reinitialisation) {
    url.searchParams.set("reinitialisation", "1");
  }
  return url.toString();
}

/** Secret TOTP (base32) lu dans une URI otpauth://, pour la saisie manuelle. */
export function secretDeUriTotp(uri: string): string | null {
  try {
    const secret = new URL(uri).searchParams.get("secret");
    return secret ? (secret.match(/.{1,4}/g)?.join(" ") ?? secret) : null;
  } catch {
    return null;
  }
}

export type EtatCompteLocal =
  | "invitation_a_envoyer"
  | "invitation_envoyee"
  | "invitation_expiree"
  | "double_authentification_a_configurer"
  | "actif";

/** État d'un compte local, pour l'écran d'administration. */
export function etatCompteLocal(compte: {
  motDePasseDefini: boolean;
  doubleAuthentification: boolean;
  invitationExpireLe: Date | null;
  maintenant: Date;
}): EtatCompteLocal {
  if (compte.motDePasseDefini) {
    return compte.doubleAuthentification ? "actif" : "double_authentification_a_configurer";
  }
  if (!compte.invitationExpireLe) {
    return "invitation_a_envoyer";
  }
  return compte.invitationExpireLe > compte.maintenant
    ? "invitation_envoyee"
    : "invitation_expiree";
}

export const LIBELLES_ETAT_COMPTE_LOCAL: Record<EtatCompteLocal, string> = {
  invitation_a_envoyer: "Invitation à envoyer",
  invitation_envoyee: "Invitation envoyée",
  invitation_expiree: "Invitation expirée",
  double_authentification_a_configurer: "Mot de passe défini, double authentification à configurer",
  actif: "Mot de passe et double authentification actifs",
};

/** Message d'une erreur de mot de passe passée par code dans l'URL (`?erreur=`). */
export function messageErreurMotDePasse(code: string | undefined): string | undefined {
  if (!code) {
    return undefined;
  }
  if (code in MESSAGES_REFUS_MOT_DE_PASSE) {
    return MESSAGES_REFUS_MOT_DE_PASSE[code as RefusMotDePasse];
  }
  return {
    lien: "Ce lien n'est plus valable. Demandez une nouvelle invitation à l'administrateur ou utilisez « Mot de passe oublié ».",
    differents: "Les deux mots de passe ne sont pas identiques.",
    actuel: "Mot de passe actuel incorrect.",
    echec: "L'enregistrement a échoué. Réessayez.",
  }[code];
}
