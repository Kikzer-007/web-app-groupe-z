import { execSync } from "node:child_process";
import { Pool } from "pg";

/**
 * Base de test : migrations, remise à zéro des comptes d'authentification
 * (pour que chaque exécution rejoue les premières connexions), puis seed
 * (référentiels, collaborateurs et données fictives).
 */
export default async function globalSetup(): Promise<void> {
  const urlMigration = process.env["DATABASE_URL_MIGRATION"] ?? "";
  if (!/_test\b/.test(new URL(urlMigration).pathname)) {
    throw new Error(`Refus : ${urlMigration} ne ressemble pas à une base de test (_test).`);
  }
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
  const bd = new Pool({ connectionString: urlMigration, max: 1 });
  try {
    await bd.query(
      'TRUNCATE TABLE "auth_session", "auth_account", "auth_verification", "auth_user" CASCADE',
    );
    // La fiche de l'inconnu, créée lors d'une exécution précédente, doit disparaître avec son compte.
    await bd.query("DELETE FROM utilisateur WHERE email = 'nouveau@groupe-z.test'");
    // Clients ouverts par les tests e2e d'une exécution précédente.
    await bd.query("DELETE FROM client WHERE email LIKE '%@ouverture-e2e.test'");
    await bd.query("DELETE FROM client_lien WHERE libelle = 'Mandat e2e'");
    await bd.query("DELETE FROM identifiant_externe WHERE identifiant LIKE 'E2E-%'");
    // Consentements créés depuis la fiche par les tests e2e (le seed n'en crée aucun).
    await bd.query("DELETE FROM consentement");
    await bd.query("DELETE FROM activite WHERE titre LIKE 'Consentement %'");
  } finally {
    await bd.end();
  }
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env: process.env });
}
