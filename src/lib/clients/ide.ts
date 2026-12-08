/**
 * Numéro d'identification des entreprises (IDE / UID) suisse : CHE-123.456.789.
 * Les huit premiers chiffres portent un chiffre de contrôle (modulo 11,
 * pondérations 5 4 3 2 7 6 5 4). Fonctions pures.
 */
const POIDS = [5, 4, 3, 2, 7, 6, 5, 4] as const;

/** Ne garde que les chiffres : "CHE-123.456.789" → "123456789". */
export function chiffresIde(saisie: string): string {
  return saisie.toUpperCase().replace(/^CHE/, "").replace(/\D/g, "");
}

/** Chiffre de contrôle attendu pour huit chiffres, ou null si le résultat n'est pas valide (reste 1). */
export function chiffreControleIde(huit: string): number | null {
  if (!/^\d{8}$/.test(huit)) return null;
  const somme = [...huit].reduce((acc, c, i) => acc + Number(c) * (POIDS[i] ?? 0), 0);
  const controle = 11 - (somme % 11);
  if (controle === 10) return null;
  return controle === 11 ? 0 : controle;
}

export function ideValide(saisie: string): boolean {
  const chiffres = chiffresIde(saisie);
  if (chiffres.length !== 9) return false;
  return chiffreControleIde(chiffres.slice(0, 8)) === Number(chiffres[8]);
}

/** Forme canonique « CHE-123.456.789 », ou null si invalide. */
export function normaliserIde(saisie: string): string | null {
  if (!ideValide(saisie)) return null;
  const c = chiffresIde(saisie);
  return `CHE-${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}`;
}

/** Génère un IDE valide à partir de huit chiffres (données fictives). */
export function fabriquerIde(huit: string): string | null {
  const controle = chiffreControleIde(huit);
  return controle === null ? null : normaliserIde(`${huit}${controle}`);
}
