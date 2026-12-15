import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { destinataires, type Courriel, type Message } from "./types";

/**
 * Implémentation « fichier » : chaque message est écrit en JSON dans un dossier
 * local (développement et tests de bout en bout, interdite en production par
 * src/env.ts). Permet d'ouvrir un lien d'invitation sans boîte d'envoi (Q30).
 */
export function courrielFichier(dossier: string): Courriel {
  return {
    async envoyer(message: Message) {
      const identifiant = randomUUID();
      await mkdir(dossier, { recursive: true });
      const nom = `${new Date().toISOString().replace(/[:.]/g, "-")}-${identifiant}.json`;
      await writeFile(
        path.join(dossier, nom),
        JSON.stringify(
          { a: destinataires(message.a), sujet: message.sujet, texte: message.texte, identifiant },
          null,
          2,
        ),
        { encoding: "utf8", mode: 0o600 },
      );
      return { fournisseur: "fichier" as const, identifiant };
    },
  };
}
