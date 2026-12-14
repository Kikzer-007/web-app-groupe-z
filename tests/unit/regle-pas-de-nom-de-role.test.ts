import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import { pasDeNomDeRole } from "../../regles-eslint/pas-de-nom-de-role.mjs";

/** Règle ESLint « pas de nom de rôle » (FMS, lot 0, étape 0.3). */
RuleTester.describe = describe;
RuleTester.it = it;

const testeur = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: "module" } });
const fichier = "/projet/src/lib/exemple.ts";

testeur.run("pas-de-nom-de-role", pasDeNomDeRole, {
  valid: [
    { code: 'decider(utilisateur, "client.lire");', filename: fichier },
    // « fiduciaire » est aussi le code d'une entité.
    { code: 'const entite = "fiduciaire";', filename: fichier },
    { code: "const n = utilisateur.roles.length;", filename: fichier },
    { code: 'const r = affectation.role === "conseiller_principal";', filename: fichier },
    // Le seul fichier qui décrit les rôles de départ.
    { code: 'const r = "direction";', filename: "/projet/src/lib/authz/permissions.ts" },
  ],
  invalid: [
    {
      code: 'if (u.role === "administrateur") {}',
      filename: fichier,
      errors: [{ messageId: "nomDeRole" }],
    },
    {
      code: "const r = { code: { not: `direction` } };",
      filename: fichier,
      errors: [{ messageId: "nomDeRole" }],
    },
    {
      code: "const ok = utilisateur.roles.includes(code);",
      filename: fichier,
      errors: [{ messageId: "rechercheRole" }],
    },
    {
      code: "const i = roles.indexOf(x);",
      filename: fichier,
      errors: [{ messageId: "rechercheRole" }],
    },
  ],
});
