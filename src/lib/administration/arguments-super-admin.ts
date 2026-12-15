/**
 * Lecture des arguments du script d'exploitation `npm run acces:super-admin`
 * (FMS lot 0, étape 0.4). Fonction pure, testée unitairement.
 *
 *   npm run acces:super-admin -- <email> --motif "<motif>"            donner le statut
 *   npm run acces:super-admin -- <email> --retirer --motif "<motif>"  le retirer
 *   npm run acces:super-admin -- --liste                              lister les titulaires
 */
export type CommandeSuperAdmin =
  { action: "liste" } | { action: "donner" | "retirer"; email: string; motif: string };

export const USAGE_SUPER_ADMIN = [
  "Usage :",
  '  npm run acces:super-admin -- <email> --motif "<motif>"',
  '  npm run acces:super-admin -- <email> --retirer --motif "<motif>"',
  "  npm run acces:super-admin -- --liste",
].join("\n");

export function lireArgumentsSuperAdmin(
  args: readonly string[],
): CommandeSuperAdmin | { erreur: string } {
  if (args.length === 1 && args[0] === "--liste") {
    return { action: "liste" };
  }
  let email: string | undefined;
  let motif: string | undefined;
  let retirer = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--retirer") {
      retirer = true;
    } else if (a === "--motif") {
      motif = args[++i];
    } else if (a.startsWith("--")) {
      return { erreur: `Option inconnue : ${a}` };
    } else if (email === undefined) {
      email = a;
    } else {
      return { erreur: `Argument en trop : ${a}` };
    }
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { erreur: "Adresse e-mail manquante ou invalide." };
  }
  const motifPropre = motif?.trim() ?? "";
  if (motifPropre.length < 3) {
    return { erreur: "Motif obligatoire (3 caractères au moins)." };
  }
  return { action: retirer ? "retirer" : "donner", email: email.toLowerCase(), motif: motifPropre };
}
