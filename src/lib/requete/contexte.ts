import type { ContexteRequete } from "@/lib/db/contexte";

/** Nom de l'en-tête posé par `src/proxy.ts` pour corréler les journaux. */
export const ENTETE_REQUETE_ID = "x-requete-id";

/**
 * Extrait le contexte de requête (identifiant, IP, user agent) d'un jeu
 * d'en-têtes HTTP. Fonction pure, testée unitairement.
 *
 * L'IP vient de `x-forwarded-for` (première valeur) : derrière Vercel ou un
 * reverse proxy, c'est la seule information disponible ; elle sert à l'audit,
 * jamais à une décision de sécurité.
 */
export function contexteDepuisEntetes(entetes: Headers): ContexteRequete {
  const forwarded = entetes.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || entetes.get("x-real-ip")?.trim() || undefined;
  const userAgent = entetes.get("user-agent")?.trim() || undefined;
  const requeteId = entetes.get(ENTETE_REQUETE_ID)?.trim() || undefined;
  return {
    requeteId: requeteId && /^[A-Za-z0-9_-]{8,64}$/.test(requeteId) ? requeteId : undefined,
    ip: ip && ip.length <= 45 ? ip : undefined,
    userAgent: userAgent?.slice(0, 512),
  };
}
