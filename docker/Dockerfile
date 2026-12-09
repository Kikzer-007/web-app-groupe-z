# syntax=docker/dockerfile:1.7
# Image de production de la web-app groupe Z.
#
#   docker build -f docker/Dockerfile -t groupez-webapp .
#   docker run --env-file .env.prod -p 3000:3000 groupez-webapp
#
# Trois étapes : dépendances, build Next.js (sortie standalone), image finale
# minimale exécutée sans privilège. Les migrations ne tournent pas depuis cette
# image : voir l'étape `migrateur` (docker/compose.*.yml, CI).

ARG NODE_VERSION=22

# ---------- 1. Dépendances ----------
FROM node:${NODE_VERSION}-alpine AS dependances
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# postinstall : prisma generate (le client est généré dans src/generated, hors dépôt).
RUN npm ci --no-audit --no-fund

# ---------- 2. Build ----------
FROM dependances AS build
WORKDIR /app
COPY . .
RUN mkdir -p public
# Variables factices : `next build` évalue src/env.ts pour chaque route (zod).
# Rien n'en est inscrit dans le bundle ; les vraies valeurs viennent de
# l'environnement d'exécution. Aucun secret ici.
ENV BUILD_STANDALONE=1 \
    NODE_ENV=production \
    APP_ENV=test \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    AUTH_SECRET=valeur-factice-de-build-sans-aucun-usage-0123456789 \
    AUTH_OIDC_FOURNISSEUR=mock
RUN npm run build

# ---------- 2b. Migrateur (optionnel) ----------
# Image utilitaire : `prisma migrate deploy` et le seed, avec DATABASE_URL_MIGRATION.
FROM dependances AS migrateur
WORKDIR /app
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
ENTRYPOINT ["npx", "prisma"]
CMD ["migrate", "deploy"]

# ---------- 3. Exécution ----------
FROM node:${NODE_VERSION}-alpine AS execution
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Utilisateur non privilégié fourni par l'image node.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Stockage local des documents (volume monté ici ; DOCUMENTS_RACINE=/app/stockage-documents).
RUN mkdir -p /app/stockage-documents && chown node:node /app/stockage-documents
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
