/**
 * Script d'exploitation : donner ou retirer le statut de super-administrateur
 * (FMS lot 0, étape 0.4 ; docs/plans/fms-lot-0.md § 3.3). Exécuté avec le
 * rôle de migration (DATABASE_URL_MIGRATION) : c'est le seul moyen de nommer
 * le premier super-administrateur. Ensuite, un super-administrateur peut
 * aussi le faire depuis l'application (étape 0.5).
 *
 * Le changement est journalisé (trigger d'audit, acteur « systeme ») avec son
 * motif. La base refuse de retirer le statut au dernier super-administrateur
 * actif. Donner le statut active le compte s'il ne l'était pas.
 */
import { Client } from "pg";
import {
  lireArgumentsSuperAdmin,
  USAGE_SUPER_ADMIN,
} from "../src/lib/administration/arguments-super-admin";

const MINIMUM_PRODUCTION = 2;

const afficher = (ligne: string) => process.stdout.write(`${ligne}\n`);

async function main() {
  const commande = lireArgumentsSuperAdmin(process.argv.slice(2));
  if ("erreur" in commande) {
    console.error(`${commande.erreur}\n\n${USAGE_SUPER_ADMIN}`);
    process.exit(2);
  }
  const url = process.env.DATABASE_URL_MIGRATION;
  if (!url) {
    console.error("DATABASE_URL_MIGRATION manquante (rôle de migration requis).");
    process.exit(2);
  }
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    if (commande.action !== "liste") {
      await db.query("BEGIN");
      // Contexte d'audit : le journal attribue le changement au script.
      await db.query(
        `SELECT set_config('app.acteur_type', 'systeme', true),
                set_config('app.acteur_libelle', 'script acces:super-admin', true)`,
      );
      const resultat = await db.query<{ id: string; actif_avant: boolean }>(
        `UPDATE utilisateur u
            SET super_admin = $2,
                super_admin_motif = $3,
                actif = CASE WHEN $2 THEN true ELSE u.actif END,
                updated_at = now()
           FROM (SELECT id, actif AS actif_avant FROM utilisateur WHERE lower(email) = $1) a
          WHERE u.id = a.id
      RETURNING u.id, a.actif_avant`,
        [commande.email, commande.action === "donner", commande.motif],
      );
      if (resultat.rowCount === 0) {
        await db.query("ROLLBACK");
        console.error(
          `Aucun collaborateur avec l'adresse ${commande.email}. ` +
            "La fiche se crée à la première connexion : connectez-vous une fois, puis relancez.",
        );
        process.exit(1);
      }
      await db.query("COMMIT");
      const active = commande.action === "donner" && !resultat.rows[0]!.actif_avant;
      afficher(
        commande.action === "donner"
          ? `Statut de super-administrateur donné à ${commande.email}${active ? " (compte activé)" : ""}.`
          : `Statut de super-administrateur retiré à ${commande.email}.`,
      );
    }
    const titulaires = await db.query<{ email: string; actif: boolean }>(
      "SELECT email, actif FROM utilisateur WHERE super_admin ORDER BY email",
    );
    afficher(`Super-administrateurs (${titulaires.rowCount}) :`);
    for (const t of titulaires.rows) {
      afficher(`  - ${t.email}${t.actif ? "" : " (inactif)"}`);
    }
    const actifs = titulaires.rows.filter((t) => t.actif).length;
    if (actifs < MINIMUM_PRODUCTION) {
      console.warn(
        `Attention : ${actifs} super-administrateur(s) actif(s). La mise en production en exige au moins ${MINIMUM_PRODUCTION}.`,
      );
    }
  } catch (e) {
    await db.query("ROLLBACK").catch(() => undefined);
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

void main();
