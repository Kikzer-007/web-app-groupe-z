import type { NextConfig } from "next";

/**
 * Configuration Next.js.
 *
 * - `output: "standalone"` : image Docker minimale (voir docker/Dockerfile).
 * - Cache Components désactivé : l'application est entièrement authentifiée,
 *   chaque page dépend de la session et chaque lecture est auditée ; un
 *   rendu dynamique classique est plus simple et plus sûr (docs/decisions.md).
 * - En-têtes de sécurité statiques ici ; la CSP avec nonce est posée par
 *   `src/proxy.ts` car elle change à chaque requête.
 */
const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: false,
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
