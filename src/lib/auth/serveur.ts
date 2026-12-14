import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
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
import { decouperNom, verifierAuthentificationForte } from "./mfa";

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
  verification: { modelName: "authVerification" },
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
  },
  onAPIError: {
    errorURL: "/connexion/erreur",
  },
  databaseHooks: {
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
          const contexte = contexteSso(ctx?.headers);
          const selection = { id: true, ...SELECTION_DROITS } as const;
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
                fournisseur: FOURNISSEUR_SSO,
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
    nextCookies(),
  ],
});

export type Auth = typeof auth;
