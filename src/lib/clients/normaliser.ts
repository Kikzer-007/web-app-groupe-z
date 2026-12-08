/**
 * Normalisations communes à la recherche et au contrôle des doublons.
 * Fonctions pures, identiques à celles appliquées côté SQL (unaccent, lower).
 */

/** Minuscules, sans accents, ponctuation et espaces réduits. */
export function normaliserTexte(valeur: string): string {
  return valeur
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normaliserEmail(valeur: string): string {
  return valeur.trim().toLowerCase();
}

/** Téléphone : chiffres et « + » initial seulement ; "0041 22 123 45 67" → "+41221234567". */
export function normaliserTelephone(valeur: string): string {
  const brut = valeur.replace(/[^\d+]/g, "");
  if (brut.startsWith("00")) return `+${brut.slice(2)}`;
  if (brut.startsWith("0") && brut.length === 10) return `+41${brut.slice(1)}`;
  return brut;
}

/** Nom d'affichage d'un client. */
export function nomAffichage(client: {
  type: "personne" | "societe";
  prenom?: string | null;
  nomFamille?: string | null;
  raisonSociale?: string | null;
}): string {
  if (client.type === "societe") {
    return (client.raisonSociale ?? "").trim();
  }
  return [client.prenom, client.nomFamille]
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(" ");
}
