import { defineConfig } from "prisma/config";

/**
 * Configuration Prisma 7.
 *
 * Les migrations s'exécutent avec le rôle propriétaire (DATABASE_URL_MIGRATION).
 * L'application, elle, se connecte avec le rôle `groupez_app` (DATABASE_URL),
 * soumis à Row Level Security. Voir docker/init-roles.sql et README.
 *
 * Les variables sont lues par `process.env` : en local, charger `.env.local`
 * avec `npm run db:*` (dotenv -e .env.local).
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL_MIGRATION"] ?? process.env["DATABASE_URL"] ?? "",
  },
});
