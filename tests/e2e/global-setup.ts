import { execSync } from "node:child_process";

/** Base de test : migrations puis seed (référentiels et collaborateurs fictifs). */
export default function globalSetup(): void {
  const urlMigration = process.env["DATABASE_URL_MIGRATION"] ?? "";
  if (!/_test\b/.test(new URL(urlMigration).pathname)) {
    throw new Error(`Refus : ${urlMigration} ne ressemble pas à une base de test (_test).`);
  }
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env: process.env });
}
