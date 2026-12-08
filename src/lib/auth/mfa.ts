/**
 * Vérification de l'authentification forte à partir des revendications OIDC.
 *
 * La 2FA est imposée par Microsoft Entra ID (accès conditionnel). La web-app
 * vérifie que le jeton le prouve via la revendication `amr` (Authentication
 * Methods References) : https://learn.microsoft.com/entra/identity-platform/id-token-claims
 *
 * Fonction pure, sans dépendance : testée dans tests/unit/mfa.test.ts.
 */

/** Méthodes `amr` considérées comme une authentification forte. */
export const METHODES_FORTES: ReadonlySet<string> = new Set([
  "mfa", // authentification multifacteur (Entra ID)
  "ngcmfa", // Windows Hello for Business avec second facteur
  "fido", // clé FIDO2 / passkey
]);

export type ResultatMfa =
  | { ok: true; methodes: string[] }
  | { ok: false; raison: "amr_absente" | "mfa_absente" | "amr_invalide"; methodes: string[] };

export function verifierAuthentificationForte(
  revendications: Record<string, unknown> | null | undefined,
  options: { exiger: boolean } = { exiger: true },
): ResultatMfa {
  const brut = revendications?.["amr"];
  if (brut === undefined || brut === null) {
    return options.exiger
      ? { ok: false, raison: "amr_absente", methodes: [] }
      : { ok: true, methodes: [] };
  }
  // Entra renvoie un tableau ; certains fournisseurs une chaîne JSON ou séparée par des espaces.
  let methodes: unknown = brut;
  if (typeof brut === "string") {
    try {
      methodes = JSON.parse(brut);
    } catch {
      methodes = brut.split(/[\s,]+/).filter(Boolean);
    }
  }
  if (!Array.isArray(methodes) || !methodes.every((m) => typeof m === "string")) {
    return { ok: false, raison: "amr_invalide", methodes: [] };
  }
  const liste = methodes.map((m) => m.toLowerCase());
  if (liste.some((m) => METHODES_FORTES.has(m))) {
    return { ok: true, methodes: liste };
  }
  return options.exiger
    ? { ok: false, raison: "mfa_absente", methodes: liste }
    : { ok: true, methodes: liste };
}

/** Sépare « Prénom Nom » en { prenom, nom } ; le nom prend tout sauf le premier mot. */
export function decouperNom(
  nomComplet: string | null | undefined,
  email: string,
): { prenom: string; nom: string } {
  const mots = (nomComplet ?? "").trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) {
    const local = email.split("@")[0] ?? "";
    return { prenom: local, nom: "" };
  }
  if (mots.length === 1) {
    return { prenom: mots[0] ?? "", nom: "" };
  }
  return { prenom: mots[0] ?? "", nom: mots.slice(1).join(" ") };
}
