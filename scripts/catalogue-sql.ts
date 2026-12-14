/**
 * Affiche le SQL qui aligne les tables `module` et `permission` sur le
 * catalogue du code (src/lib/authz/catalogue.ts), à coller à la fin d'une
 * migration quand un module ou une permission change.
 *
 *   npm run acces:catalogue-sql
 */
import { sqlCatalogue } from "../src/lib/authz/catalogue";

process.stdout.write(sqlCatalogue());
