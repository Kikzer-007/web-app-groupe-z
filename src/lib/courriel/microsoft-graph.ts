import { destinataires, type Courriel, type Message } from "./types";

/**
 * Implémentation Microsoft Graph (Microsoft 365) : envoi depuis une boîte
 * dédiée (`COURRIEL_EXPEDITEUR`) avec une application Entra ID en
 * `client_credentials` (permission d'application `Mail.Send`, idéalement
 * restreinte à cette boîte par une politique d'accès aux applications).
 *
 * Prête à configurer, non activée en phase 1. Les données transitent par
 * Microsoft 365 (tenant du groupe) : à inscrire dans le registre des
 * traitements avant activation.
 */
export type ConfigurationGraph = {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  expediteur: string;
  /** Injectable pour les tests. */
  fetch?: typeof fetch;
  /** Émetteur et API, surchargeables pour les tests. */
  urlJeton?: string;
  urlGraph?: string;
};

export function creerCourrielGraph(config: ConfigurationGraph): Courriel {
  for (const cle of ["tenantId", "clientId", "clientSecret", "expediteur"] as const) {
    if (!config[cle]) {
      throw new Error(`Courriel Microsoft Graph : configuration incomplète (${cle})`);
    }
  }
  const appeler = config.fetch ?? fetch;
  const urlJeton =
    config.urlJeton ??
    `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`;
  const urlGraph = config.urlGraph ?? "https://graph.microsoft.com/v1.0";

  let jeton: { valeur: string; expireA: number } | undefined;

  async function obtenirJeton(): Promise<string> {
    if (jeton && jeton.expireA > Date.now() + 60_000) {
      return jeton.valeur;
    }
    const reponse = await appeler(urlJeton, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
    });
    if (!reponse.ok) {
      throw new Error(`Courriel Microsoft Graph : jeton refusé (${reponse.status})`);
    }
    const corps = (await reponse.json()) as { access_token?: string; expires_in?: number };
    if (!corps.access_token) {
      throw new Error("Courriel Microsoft Graph : réponse de jeton sans access_token");
    }
    jeton = { valeur: corps.access_token, expireA: Date.now() + (corps.expires_in ?? 3600) * 1000 };
    return jeton.valeur;
  }

  return {
    async envoyer(message: Message) {
      const a = destinataires(message.a);
      if (a.length === 0) {
        throw new Error("Courriel : aucun destinataire");
      }
      const acces = await obtenirJeton();
      const reponse = await appeler(
        `${urlGraph}/users/${encodeURIComponent(config.expediteur)}/sendMail`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${acces}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            message: {
              subject: message.sujet,
              body: message.html
                ? { contentType: "HTML", content: message.html }
                : { contentType: "Text", content: message.texte },
              toRecipients: a.map((adresse) => ({ emailAddress: { address: adresse } })),
            },
            saveToSentItems: true,
          }),
        },
      );
      if (!reponse.ok) {
        throw new Error(`Courriel Microsoft Graph : envoi refusé (${reponse.status})`);
      }
      return {
        fournisseur: "microsoft-graph" as const,
        identifiant: reponse.headers.get("request-id") ?? undefined,
      };
    },
  };
}
