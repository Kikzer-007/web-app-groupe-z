/** Un e-mail à envoyer. Texte brut obligatoire, HTML facultatif (alternative). */
export type Message = {
  a: string | readonly string[];
  sujet: string;
  texte: string;
  html?: string;
};

export type ResultatEnvoi = {
  fournisseur: "journal" | "fichier" | "microsoft-graph";
  /** Identifiant renvoyé par le fournisseur, quand il en donne un. */
  identifiant?: string;
};

/** Interface unique d'envoi ; les implémentations vivent dans ce dossier. */
export interface Courriel {
  envoyer(message: Message): Promise<ResultatEnvoi>;
}

export function destinataires(a: Message["a"]): string[] {
  return (typeof a === "string" ? [a] : [...a]).map((d) => d.trim()).filter(Boolean);
}
