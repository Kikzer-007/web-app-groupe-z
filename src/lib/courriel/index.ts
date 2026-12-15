import "server-only";
import { env } from "@/env";
import { creerCourrielGraph } from "./microsoft-graph";
import { courrielFichier } from "./fichier";
import { courrielJournal } from "./journal";
import type { Courriel } from "./types";

export type { Courriel, Message, ResultatEnvoi } from "./types";

/**
 * Point d'entrée du module courriel (docs/questions.md Q13).
 *
 * Aucun e-mail n'est envoyé en phase 1 : le fournisseur par défaut `journal`
 * se contente d'écrire une ligne de log. Quand la boîte dédiée et
 * l'enregistrement d'application Entra existeront, poser
 * `COURRIEL_FOURNISSEUR=microsoft-graph` et les variables `GRAPH_*`
 * (README, section « Envoi d'e-mails »).
 */
let instance: Courriel | undefined;

export function courriel(): Courriel {
  if (!instance) {
    instance =
      env.COURRIEL_FOURNISSEUR === "microsoft-graph"
        ? creerCourrielGraph({
            tenantId: env.GRAPH_TENANT_ID ?? "",
            clientId: env.GRAPH_CLIENT_ID ?? "",
            clientSecret: env.GRAPH_CLIENT_SECRET ?? "",
            expediteur: env.COURRIEL_EXPEDITEUR ?? "",
          })
        : env.COURRIEL_FOURNISSEUR === "fichier"
          ? courrielFichier(env.COURRIEL_DOSSIER)
          : courrielJournal();
  }
  return instance;
}
