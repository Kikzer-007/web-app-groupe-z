import "server-only";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import {
  genericOAuth,
  microsoftEntraId,
  type GenericOAuthConfig,
} from "better-auth/plugins/generic-oauth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { env } from "@/env";
import { clientPourAdaptateurAuth, transactionPour, type ContexteAcces } from "@/lib/db";
import { journaliserEvenement } from "@/lib/audit";
import { contexteDepuisEntetes } from "@/lib/requete/contexte";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { courriel } from "@/lib/courriel";
import {
  lienActivation,
  MESSAGES_REFUS_MOT_DE_PASSE,
  REINITIALISATION_DUREE_S,
  VERROU_ECHECS,
  VERROU_FENETRE_MS,
} from "./compte-local-regles";
import { decouperNom, verifierAuthentificationForte } from "./mfa";
import { refusMotDePasse } from "./mot-de-passe";

/** Identifiant unique du fournisseur, identique pour Entra et pour le serveur fictif. */
export const FOURNISSEUR_SSO = "microsoft-entra-id";

/** Durées de session : 8 h glissantes (rafraîchies toutes les 30 min), 12 h absolues (src/lib/auth/session.ts). */
export const SESSION_DUREE_GLISSANTE_S = 8 * 60 * 60;
export const SESSION_RAFRAICHISSEMENT_S = 30 * 60;
export const SESSION_DUREE_ABSOLUE_MS = 12 * 60 * 60 * 1000;

function fournisseur(): GenericOAuthConfig {
  if (env.AUTH_OIDC_FOURNISSEUR === "entra") {
    return microsoftEntraId({
      clientId: env.ENTRA_CLIENT_ID ?? "",
      clientSecret: env.ENTRA_CLIENT_SECRET ?? "",
      tenantId: env.ENTRA_TENANT_ID ?? "",
      scopes: ["openid", "profile", "email"],
      pkce: true,
    });
  }
  // Serveur OIDC fictif (scripts/oidc-mock.ts) : développement et tests seulement.
  return {
    providerId: FOURNISSEUR_SSO,
    name: "Serveur OIDC fictif",
    discoveryUrl: `${env.OIDC_MOCK_ISSUER}/.well-known/openid-configuration`,
    clientId: "groupez-dev",
    clientSecret: "groupez-dev-secret",
    scopes: ["openid", "profile", "email"],
    pkce: true,
    requireIdTokenVerification: true,
  };
}

function contexteSso(headers?: Headers | null): ContexteAcces {
  return {
    type: "systeme",
    libelle: "sso",
    requete: headers ? contexteDepuisEntetes(headers) : undefined,
  };
}

/** Fournisseur inscrit au journal pour une connexion par mot de passe. */
export const FOURNISSEUR_LOCAL = "local";

/** Chemins better-auth d'une connexion par mot de passe et de sa double authentification. */
const CHEMIN_CONNEXION_LOCALE = "/sign-in/email";
const CHEMINS_DOUBLE_AUTHENTIFICATION = new Set([
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
]);
/**
 * Points d'entrée de better-auth fermés : inscription libre, désactivation de
 * la double authentification par l'utilisateur, codes par e-mail, changement
 * d'adresse et suppression de compte (seul l'administrateur gère les comptes).
 */
const CHEMINS_FERMES = new Set([
  "/sign-up/email",
  "/two-factor/disable",
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
  "/change-email",
  "/delete-user",
  "/set-password",
]);

async function methodeDe(utilisateurId: string) {
  return transactionPour(contexteSso(), (tx) =>
    tx.utilisateur.findUnique({
      where: { id: utilisateurId },
      select: { methodeConnexion: true, actif: true },
    }),
  );
}

/** Échecs récents par mot de passe pour cette adresse (verrouillage temporaire). */
async function echecsRecents(email: string): Promise<number> {
  const [ligne] = await transactionPour(
    contexteSso(),
    (tx) => tx.$queryRaw<{ n: number }[]>`
      SELECT app_echecs_connexion_locale(${email.toLowerCase()}, ${new Date(Date.now() - VERROU_FENETRE_MS)}) AS n`,
  );
  return ligne?.n ?? 0;
}

function lireChaine(corps: unknown, cle: string): string | null {
  if (corps && typeof corps === "object" && cle in corps) {
    const valeur = (corps as Record<string, unknown>)[cle];
    return typeof valeur === "string" ? valeur : null;
  }
  return null;
}

export const auth = betterAuth({
  appName: "Groupe Z",
  baseURL: env.APP_URL,
  basePath: "/api/auth",
  secret: env.AUTH_SECRET,
  trustedOrigins: [env.APP_URL],
  database: prismaAdapter(clientPourAdaptateurAuth(), { provider: "postgresql" }),
  user: {
    modelName: "authUser",
    additionalFields: {
      // Alimenté par mapProfileToUser (revendication oid) ; aucune autre voie de création n'existe.
      entraObjectId: { type: "string", required: false },
    },
    /**
     * Garde-fou MFA : à chaque création de compte, liaison ou connexion SSO,
     * le jeton doit prouver une authentification forte. Sinon refus, journalisé.
     */
    validateUserInfo: async ({ user, source }, ctx) => {
      if (source.method !== "oauth") {
        return { error: "methode_non_autorisee" };
      }
      // GU-6 : une adresse dotée d'un compte local ne se connecte pas par Microsoft.
      const fiche = user.email
        ? await transactionPour(contexteSso(), (tx) =>
            tx.utilisateur.findUnique({
              where: { email: user.email!.toLowerCase() },
              select: { methodeConnexion: true },
            }),
          )
        : null;
      if (fiche?.methodeConnexion === "local") {
        await journaliserEvenement(contexteSso(ctx.headers), {
          action: "connexion_refusee",
          ressource: "sso",
          details: { email: user.email ?? null, raison: "compte_local" },
        });
        return {
          error: "compte_local",
          errorDescription: "Ce compte se connecte par e-mail et mot de passe.",
        };
      }
      const resultat = verifierAuthentificationForte(source.oauth?.profile, {
        exiger: env.AUTH_MFA_EXIGER,
      });
      if (!resultat.ok) {
        await journaliserEvenement(contexteSso(ctx.headers), {
          action: "connexion_refusee",
          ressource: "sso",
          details: {
            email: user.email ?? null,
            raison: resultat.raison,
            methodes: resultat.methodes,
          },
        });
        return { error: "mfa_requise", errorDescription: "Authentification forte requise." };
      }
    },
  },
  session: {
    modelName: "authSession",
    expiresIn: SESSION_DUREE_GLISSANTE_S,
    updateAge: SESSION_RAFRAICHISSEMENT_S,
    cookieCache: { enabled: false },
  },
  account: {
    modelName: "authAccount",
    encryptOAuthTokens: true,
    accountLinking: { enabled: true, trustedProviders: [FOURNISSEUR_SSO] },
  },
  // Jetons (invitations, réinitialisations, défis 2FA) stockés hachés.
  verification: { modelName: "authVerification", storeIdentifier: "hashed" },
  /**
   * Compte local (FMS lot 0, étape 0.8, GU-3) : pas d'inscription libre, le
   * compte est créé par un administrateur puis activé par invitation (lien de
   * réinitialisation valable 72 h, src/lib/auth/invitation.ts).
   */
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: REINITIALISATION_DUREE_S,
    revokeSessionsOnPasswordReset: true,
    /** « Mot de passe oublié » : seulement pour un compte local actif déjà activé. */
    sendResetPassword: async ({ user, token }) => {
      const fiche = await methodeDe(user.id);
      const motDePasse = await clientPourAdaptateurAuth().authAccount.count({
        where: { userId: user.id, providerId: "credential" },
      });
      if (fiche?.methodeConnexion !== "local" || !fiche.actif || motDePasse === 0) {
        return;
      }
      await courriel().envoyer({
        a: user.email,
        sujet: "Groupe Z : réinitialisation de votre mot de passe",
        texte: [
          "Bonjour,",
          "",
          "Une réinitialisation du mot de passe de votre compte Groupe Z a été demandée.",
          `Pour choisir un nouveau mot de passe, ouvrez ce lien (valable une heure) : ${lienActivation(env.APP_URL, token, true)}`,
          "",
          "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.",
        ].join("\n"),
      });
      await journaliserEvenement(contexteSso(), {
        action: "modification",
        ressource: "mot_de_passe",
        ressourceId: user.id,
        details: { evenement: "reinitialisation_demandee" },
      });
    },
    onPasswordReset: async ({ user }) => {
      await transactionPour(contexteSso(), (tx) =>
        tx.utilisateur.updateMany({
          where: { id: user.id, methodeConnexion: "local" },
          data: { invitationExpireLe: null },
        }),
      );
      await journaliserEvenement(contexteSso(), {
        action: "modification",
        ressource: "mot_de_passe",
        ressourceId: user.id,
        details: { evenement: "mot_de_passe_defini" },
      });
    },
  },
  advanced: {
    cookiePrefix: "groupez",
    useSecureCookies: env.APP_URL.startsWith("https://"),
    // Identifiants générés par better-auth (UUID aléatoires) ; le hook user.create.before
    // peut les remplacer par l'identifiant d'une fiche Utilisateur existante.
    database: { generateId: () => crypto.randomUUID() },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: env.AUTH_LIMITE_PAR_MINUTE,
    customRules: {
      "/sign-in/email": { window: 60, max: Math.min(10, env.AUTH_LIMITE_PAR_MINUTE) },
      "/request-password-reset": { window: 300, max: Math.min(5, env.AUTH_LIMITE_PAR_MINUTE) },
      "/two-factor/*": { window: 60, max: Math.min(10, env.AUTH_LIMITE_PAR_MINUTE) },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (CHEMINS_FERMES.has(ctx.path)) {
        throw new APIError("FORBIDDEN", { message: "Opération non disponible.", code: "FERME" });
      }
      if (ctx.path === CHEMIN_CONNEXION_LOCALE) {
        const email = lireChaine(ctx.body, "email");
        if (email && (await echecsRecents(email)) >= VERROU_ECHECS) {
          await journaliserEvenement(contexteSso(ctx.headers), {
            action: "connexion_refusee",
            ressource: "connexion_locale_verrou",
            details: { email: email.toLowerCase(), raison: "verrouillage" },
          });
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Trop d'essais : réessayez dans quinze minutes.",
            code: "VERROUILLE",
          });
        }
      }
      if (CHEMINS_DOUBLE_AUTHENTIFICATION.has(ctx.path)) {
        // Pas d'« appareil de confiance » : le code est demandé à chaque connexion.
        const corps = ctx.body as Record<string, unknown> | undefined;
        if (corps?.["trustDevice"]) {
          throw new APIError("BAD_REQUEST", {
            message: "Appareil de confiance non disponible.",
            code: "APPAREIL_DE_CONFIANCE",
          });
        }
      }
      if (ctx.path === "/reset-password" || ctx.path === "/change-password") {
        const refus = await refusMotDePasse(lireChaine(ctx.body, "newPassword") ?? "");
        if (refus) {
          throw new APIError("BAD_REQUEST", {
            message: MESSAGES_REFUS_MOT_DE_PASSE[refus],
            code: `MOT_DE_PASSE_${refus.toUpperCase()}`,
          });
        }
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const echec = ctx.context.returned instanceof APIError;
      if (ctx.path === CHEMIN_CONNEXION_LOCALE && echec) {
        const erreur = ctx.context.returned as APIError;
        if (erreur.body?.code !== "VERROUILLE") {
          await journaliserEvenement(contexteSso(ctx.headers), {
            action: "connexion_refusee",
            ressource: "connexion_locale",
            details: {
              email: (lireChaine(ctx.body, "email") ?? "").toLowerCase(),
              raison: "identifiants",
            },
          });
        }
      }
      if (CHEMINS_DOUBLE_AUTHENTIFICATION.has(ctx.path) && echec) {
        await journaliserEvenement(contexteSso(ctx.headers), {
          action: "connexion_refusee",
          ressource: "double_authentification",
          details: {
            raison: (ctx.context.returned as APIError).body?.code ?? "code_invalide",
          },
        });
      }
      if (ctx.path === "/change-password" && !echec && ctx.context.session) {
        await journaliserEvenement(contexteSso(ctx.headers), {
          action: "modification",
          ressource: "mot_de_passe",
          ressourceId: ctx.context.session.user.id,
          details: { evenement: "mot_de_passe_modifie" },
        });
      }
      if (ctx.path === "/two-factor/verify-totp" && !echec && ctx.context.session) {
        // Fin de l'enrôlement (première vérification) : journalisée une fois.
        const compte = ctx.context.session.user as { id: string; twoFactorEnabled?: boolean };
        if (!compte.twoFactorEnabled) {
          await journaliserEvenement(contexteSso(ctx.headers), {
            action: "modification",
            ressource: "double_authentification",
            ressourceId: compte.id,
            details: { evenement: "activee" },
          });
        }
      }
    }),
  },
  onAPIError: {
    errorURL: "/connexion/erreur",
  },
  databaseHooks: {
    account: {
      create: {
        /**
         * GU-6 : un seul moyen de connexion par compte. Un mot de passe n'est
         * enregistré que pour un compte local ; un compte local ne se lie
         * jamais à Microsoft. Toute création de compte passe par ici.
         */
        before: async (account) => {
          const fiche = await methodeDe(account.userId);
          const local = fiche?.methodeConnexion === "local";
          if ((account.providerId === "credential") !== local) {
            throw new APIError("FORBIDDEN", {
              message: "Méthode de connexion non autorisée pour ce compte.",
              code: "METHODE_CONNEXION",
            });
          }
        },
      },
    },
    user: {
      create: {
        /**
         * Si un collaborateur a déjà été créé par un administrateur (même e-mail),
         * le compte d'authentification reprend son identifiant : une seule fiche.
         */
        before: async (user) => {
          const existant = await transactionPour(contexteSso(), (tx) =>
            tx.utilisateur.findUnique({
              where: { email: user.email.toLowerCase() },
              select: { id: true },
            }),
          );
          return {
            data: {
              ...user,
              email: user.email.toLowerCase(),
              ...(existant ? { id: existant.id } : {}),
            },
          };
        },
        /** Sinon, fiche métier créée inactive, sans rôle : activation par un administrateur. */
        after: async (user) => {
          const entraObjectId =
            typeof user["entraObjectId"] === "string" ? user["entraObjectId"] : null;
          await transactionPour(contexteSso(), async (tx) => {
            const existant = await tx.utilisateur.findUnique({
              where: { id: user.id },
              select: { id: true },
            });
            if (existant) {
              await tx.utilisateur.update({ where: { id: user.id }, data: { entraObjectId } });
              return;
            }
            const { prenom, nom } = decouperNom(user.name, user.email);
            await tx.utilisateur.create({
              data: { id: user.id, email: user.email, prenom, nom, entraObjectId, actif: false },
            });
          });
        },
      },
    },
    session: {
      create: {
        /**
         * Chaque connexion est journalisée et horodatée sur la fiche. Si la fiche
         * métier a disparu alors que le compte d'authentification existe encore
         * (fiche supprimée par un administrateur), elle est recréée inactive et
         * sans rôle : la personne retombe sur « compte en attente ».
         */
        after: async (session, ctx) => {
          // Connexion par mot de passe d'un compte à double authentification :
          // better-auth crée puis supprime une session provisoire en attendant
          // le code. Seule la session définitive est journalisée.
          if (ctx?.path === CHEMIN_CONNEXION_LOCALE) {
            const compte = await clientPourAdaptateurAuth().authUser.findUnique({
              where: { id: session.userId },
              select: { twoFactorEnabled: true },
            });
            if (compte?.twoFactorEnabled) {
              return;
            }
          }
          const contexte = contexteSso(ctx?.headers);
          const selection = { id: true, methodeConnexion: true, ...SELECTION_DROITS } as const;
          const utilisateur = await transactionPour(contexte, async (tx) => {
            const existant = await tx.utilisateur.findUnique({
              where: { id: session.userId },
              select: { id: true },
            });
            if (existant) {
              return tx.utilisateur.update({
                where: { id: session.userId },
                data: { derniereConnexion: new Date() },
                select: selection,
              });
            }
            const compte = await tx.authUser.findUniqueOrThrow({
              where: { id: session.userId },
              select: { email: true, name: true },
            });
            const homonyme = await tx.utilisateur.findUnique({
              where: { email: compte.email },
              select: { id: true },
            });
            if (homonyme) {
              // Incohérence à corriger par un administrateur : on refuse plutôt que de fusionner à l'aveugle.
              throw new Error(
                `Fiche ${compte.email} présente sous un autre identifiant que le compte d'authentification.`,
              );
            }
            const { prenom, nom } = decouperNom(compte.name, compte.email);
            return tx.utilisateur.create({
              data: {
                id: session.userId,
                email: compte.email,
                prenom,
                nom,
                actif: false,
                derniereConnexion: new Date(),
              },
              select: selection,
            });
          });
          // Une seule méthode par compte (GU-6) : elle dit par où la personne est entrée.
          const fournisseur =
            utilisateur.methodeConnexion === "local" ? FOURNISSEUR_LOCAL : FOURNISSEUR_SSO;
          // Compte en attente (sans rôle) : contexte sans droit, qui suffit à écrire dans le journal.
          const droits = droitsDeFiche(utilisateur);
          await journaliserEvenement(
            {
              type: "utilisateur",
              utilisateurId: utilisateur.id,
              roles: droits.roles,
              entites: droits.entites,
              permissions: droits.permissions,
              perimetres: droits.perimetres,
              requete: contexte.requete,
            },
            {
              action: "connexion",
              ressource: "sso",
              ressourceId: session.id,
              details: {
                actif: utilisateur.actif,
                roles: droits.roles,
                fournisseur,
              },
            },
          );
        },
      },
    },
  },
  plugins: [
    genericOAuth({
      config: [
        {
          ...fournisseur(),
          mapProfileToUser: (profil) => ({
            name:
              typeof profil["name"] === "string"
                ? profil["name"]
                : (profil["email"] as string | undefined),
            entraObjectId:
              typeof profil["oid"] === "string"
                ? profil["oid"]
                : typeof profil["sub"] === "string"
                  ? profil["sub"]
                  : undefined,
          }),
        },
      ],
    }),
    twoFactor({
      issuer: "Groupe Z",
      schema: { twoFactor: { modelName: "authTwoFactor" } },
      // Défi de double authentification : 5 minutes après le mot de passe.
      twoFactorCookieMaxAge: 300,
      accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 900 },
      backupCodeOptions: { amount: 10, length: 10 },
    }),
    nextCookies(),
  ],
});

export type Auth = typeof auth;
