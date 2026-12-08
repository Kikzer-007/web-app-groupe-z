import { execSync } from "node:child_process";

/**
 * Prépare la base de test : applique les migrations avec le rôle propriétaire.
 * Variables attendues (voir .env.test) : DATABASE_URL, DATABASE_URL_MIGRATION.
 */
export default function setup(): void {
  const urlMigration = process.env["DATABASE_URL_MIGRATION"];
  const urlApp = process.env["DATABASE_URL"];
  if (!urlMigration || !urlApp) {
    throw new Error(
      "Tests d'intégration : DATABASE_URL et DATABASE_URL_MIGRATION sont requis (npm run test:integration charge .env.test).",
    );
  }
  if (!/_test\b/.test(new URL(urlMigration).pathname)) {
    throw new Error(`Refus : la base ${urlMigration} ne ressemble pas à une base de test (_test).`);
  }
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL_MIGRATION: urlMigration },
  });
}
