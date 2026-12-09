import type { NextConfig } from "next";

/**
 * Configuration Next.js.
 *
 * - `output: "standalone"` seulement pour l'image Docker (BUILD_STANDALONE=1) :
 *   `next start`, utilisé par Vercel et par les tests e2e, ne le supporte pas.
 * - Cache Components désactivé : l'application est entièrement authentifiée,
 *   chaque page dépend de la session et chaque lecture est auditée ; un
 *   rendu dynamique classique est plus simple et plus sûr (docs/decisions.md).
 * - Limite du corps des Server Actions relevée pour le dépôt de documents (25 Mo).
 * - En-têtes de sécurité statiques ici ; la CSP avec nonce est posée par
 *   `src/proxy.ts` car elle change à chaque requête.
 */
const nextConfig: NextConfig = {
  output: process.env["BUILD_STANDALONE"] === "1" ? "standalone" : undefined,
  cacheComponents: false,
  experimental: {
    // Dépôt de documents par Server Action : 25 Mo de fichier plus les champs du formulaire.
    serverActions: { bodySizeLimit: "26mb" },
  },
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
