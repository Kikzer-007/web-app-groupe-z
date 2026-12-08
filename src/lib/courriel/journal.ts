import { randomUUID } from "node:crypto";
import { destinataires, type Courriel, type Message } from "./types";

/**
 * Implémentation « journal » : n'envoie rien, écrit une ligne de log
 * (développement, tests, et phase 1 tant qu'aucune boîte n'est configurée).
 * Le corps du message n'est pas journalisé : il peut contenir des données client.
 */
export function courrielJournal(
  ecrire: (ligne: string) => void = (ligne) => console.warn(ligne),
): Courriel {
  return {
    async envoyer(message: Message) {
      const identifiant = randomUUID();
      ecrire(
        `[courriel] non envoyé (fournisseur journal) · à : ${destinataires(message.a).join(", ")} · sujet : ${message.sujet} · ${message.texte.length} caractères · ${identifiant}`,
      );
      return { fournisseur: "journal" as const, identifiant };
    },
  };
}
