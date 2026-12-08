import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Vérification du jeton de service des appels Windmill → /api/integration/*.
 *
 * Fonction pure, testée unitairement. Deux jetons peuvent être valides en même
 * temps (`courant` et `precedent`) pour permettre une rotation sans coupure :
 * on publie le nouveau jeton, on bascule Windmill, puis on retire l'ancien.
 */
export type JetonsService = {
  courant?: string;
  precedent?: string;
};

export type VerificationJeton =
  | { ok: true; generation: "courant" | "precedent" }
  | {
      ok: false;
      raison: "jeton_absent" | "jeton_mal_forme" | "jeton_invalide" | "service_desactive";
    };

const EMPREINTE = (valeur: string) => createHash("sha256").update(valeur, "utf8").digest();

/** Comparaison en temps constant : les empreintes SHA-256 ont toujours la même taille. */
export function jetonsEgaux(a: string, b: string): boolean {
  return timingSafeEqual(EMPREINTE(a), EMPREINTE(b));
}

/** Extrait le jeton d'un en-tête `Authorization: Bearer <jeton>`. */
export function extraireJeton(authorization: string | null): string | null {
  if (!authorization) return null;
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{16,512})$/.exec(authorization.trim());
  return m?.[1] ?? null;
}

export function verifierJetonService(
  authorization: string | null,
  jetons: JetonsService,
): VerificationJeton {
  if (!jetons.courant) {
    // Toujours comparer quelque chose pour ne pas révéler l'état par le temps de réponse.
    return { ok: false, raison: "service_desactive" };
  }
  if (!authorization) {
    return { ok: false, raison: "jeton_absent" };
  }
  const jeton = extraireJeton(authorization);
  if (!jeton) {
    return { ok: false, raison: "jeton_mal_forme" };
  }
  if (jetonsEgaux(jeton, jetons.courant)) {
    return { ok: true, generation: "courant" };
  }
  if (jetons.precedent && jetonsEgaux(jeton, jetons.precedent)) {
    return { ok: true, generation: "precedent" };
  }
  return { ok: false, raison: "jeton_invalide" };
}
