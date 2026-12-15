/**
 * Serveur OpenID Connect fictif pour le développement et les tests.
 *
 * Joue le rôle de Microsoft Entra ID : découverte, JWKS, code + PKCE, id_token
 * signé (RS256) avec nonce. Aucune authentification réelle : le compte
 * « connecté » se choisit par une route de pilotage.
 *
 *   npm run oidc:mock                 démarre sur http://localhost:9400
 *   GET /_comptes                     liste des comptes fictifs
 *   GET /_connexion-sous?email=courtier@groupe-z.test&mfa=1
 *                                     choisit le compte et simule (ou non) la MFA
 *
 * Interdit en production (voir src/env.ts : AUTH_OIDC_FOURNISSEUR=mock refusé).
 */
import { Events, OAuth2Server, type MutableToken, type MutableResponse } from "oauth2-mock-server";

export type CompteFictif = { email: string; nom: string; oid: string };

export const COMPTES_FICTIFS: readonly CompteFictif[] = [
  {
    email: "courtier@groupe-z.test",
    nom: "Claire Courtier",
    oid: "00000000-0000-4000-8000-000000000001",
  },
  {
    email: "fiduciaire@groupe-z.test",
    nom: "Fabien Fiduciaire",
    oid: "00000000-0000-4000-8000-000000000002",
  },
  {
    email: "informaticien@groupe-z.test",
    nom: "Inès Informaticienne",
    oid: "00000000-0000-4000-8000-000000000003",
  },
  {
    email: "backoffice@groupe-z.test",
    nom: "Bastien Backoffice",
    oid: "00000000-0000-4000-8000-000000000004",
  },
  {
    email: "direction@groupe-z.test",
    nom: "Dominique Direction",
    oid: "00000000-0000-4000-8000-000000000005",
  },
  { email: "admin@groupe-z.test", nom: "Alex Admin", oid: "00000000-0000-4000-8000-000000000006" },
  // Super-administrateur fictif (étape 0.4) : le statut seul, sans rôle.
  {
    email: "superadmin@groupe-z.test",
    nom: "Sam Super",
    oid: "00000000-0000-4000-8000-000000000007",
  },
  // Inconnu de la web-app : arrive inactif, sans rôle.
  {
    email: "nouveau@groupe-z.test",
    nom: "Nadia Nouvelle",
    oid: "00000000-0000-4000-8000-000000000099",
  },
];

type Etat = { compte: CompteFictif; mfa: boolean };

export async function demarrerOidcMock(
  port = Number(process.env["OIDC_MOCK_PORT"] ?? 9400),
  hote = "localhost",
) {
  const serveur = new OAuth2Server();
  await serveur.issuer.keys.generate("RS256");

  const etat: Etat = { compte: COMPTES_FICTIFS[0]!, mfa: true };

  const revendications = () => ({
    sub: etat.compte.oid,
    oid: etat.compte.oid,
    email: etat.compte.email,
    email_verified: true,
    preferred_username: etat.compte.email,
    name: etat.compte.nom,
    amr: etat.mfa ? ["pwd", "mfa"] : ["pwd"],
    tid: "00000000-0000-4000-8000-00000000tena",
  });

  serveur.service.on(Events.BeforeTokenSigning, (token: MutableToken) => {
    Object.assign(token.payload, revendications());
    // better-auth vérifie l'audience de l'id_token : le client_id du jeu de test.
    token.payload["aud"] = "groupez-dev";
  });
  serveur.service.on(Events.BeforeUserinfo, (reponse: MutableResponse) => {
    reponse.body = revendications();
  });

  serveur.service.addRoute("GET", "/_comptes", (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ courant: etat, comptes: COMPTES_FICTIFS }));
  });
  serveur.service.addRoute("GET", "/_connexion-sous", (req, res) => {
    const url = new URL(req.url ?? "/", `http://${hote}:${port}`);
    const email = url.searchParams.get("email")?.toLowerCase();
    const compte = COMPTES_FICTIFS.find((c) => c.email === email);
    if (!compte) {
      res.statusCode = 404;
      res.end(
        JSON.stringify({ erreur: "compte inconnu", comptes: COMPTES_FICTIFS.map((c) => c.email) }),
      );
      return;
    }
    etat.compte = compte;
    etat.mfa = url.searchParams.get("mfa") !== "0";
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(etat));
  });

  await serveur.start(port, hote);
  return serveur;
}

const lanceDirectement =
  process.argv[1]?.endsWith("oidc-mock.ts") || process.argv[1]?.endsWith("oidc-mock.js");
if (lanceDirectement) {
  demarrerOidcMock().then((s) => {
    console.warn(`Serveur OIDC fictif : ${s.issuer.url}`);
  });
}
