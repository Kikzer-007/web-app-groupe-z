import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy Next.js (ex-middleware) : exécuté avant chaque requête.
 *
 * - Identifiant de requête (`x-requete-id`) propagé au serveur pour corréler le
 *   journal d'audit et les logs.
 * - Content Security Policy avec nonce par requête : scripts `'strict-dynamic'`.
 *   Les styles inline restent autorisés (attributs `style` rendus côté serveur
 *   par React et Radix), ce qui n'ouvre pas d'exécution de script.
 *
 * Aucune décision d'autorisation ici : elles vivent dans src/lib/authz.
 */
export function proxy(request: NextRequest) {
  const requeteId = crypto.randomUUID().replace(/-/g, "");
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    // Aperçu des documents (PDF, images) servis par /api/documents/[id] dans un cadre.
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://login.microsoftonline.com",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const entetesRequete = new Headers(request.headers);
  entetesRequete.set("x-requete-id", requeteId);
  entetesRequete.set("x-nonce", nonce);
  entetesRequete.set("Content-Security-Policy", csp);

  const reponse = NextResponse.next({ request: { headers: entetesRequete } });
  reponse.headers.set("Content-Security-Policy", csp);
  reponse.headers.set("x-requete-id", requeteId);
  return reponse;
}

export const config = {
  matcher: [
    // Tout sauf les fichiers statiques de Next et les images.
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
