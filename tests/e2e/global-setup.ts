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
    // Base de test remise à zéro : les tests d'intégration et une exécution e2e précédente y
    // laissent des lignes ; le seed (upsert) recrée tout le jeu de données fictives.
    await bd.query(
      'TRUNCATE TABLE "journal_audit", "correspondance_service", "contact_client", "contact", "element_validation", "ordre_externe", "demande_piece", "relance", "echeance", "opportunite", "declenchement_regle", "evenement_metier", "regle", "effacement_client", "duree_conservation", "document", "tache", "activite", "consentement", "texte_consentement", "identifiant_externe", "client_lien", "client_entite", "affectation", "client", "permission_utilisateur", "utilisateur", "role_entite", "role", "entite", "auth_session", "auth_account", "auth_verification", "auth_user" CASCADE',
    );
    await bd.query("SELECT setval('client_numero_groupe_seq', 1, false)");
    await bd.query("SELECT setval('mandat_numero_seq', 1, false)");
  } finally {
    await bd.end();
  }
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env: process.env });
}
