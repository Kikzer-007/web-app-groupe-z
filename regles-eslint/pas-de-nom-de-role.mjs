/**
 * Règle ESLint locale (FMS, lot 0, étape 0.3) : le code de l'application ne
 * décide jamais d'un droit par le nom d'un rôle. Les rôles sont administrables
 * en base ; un droit se vérifie par permission (`decider`, `app_a_permission`)
 * ou par périmètre. Signale :
 *
 * - une chaîne égale au code d'un rôle de départ (« fiduciaire » n'est pas
 *   visé : c'est aussi le code d'une entité) ;
 * - une recherche dans une liste de rôles (`x.roles.includes(...)`, `indexOf`).
 *
 * Seul `src/lib/authz/permissions.ts` (rôles de départ : seed, migration,
 * tests) peut nommer les rôles.
 */
export const CODES_ROLES_VISES = new Set([
  "courtier",
  "informaticien",
  "back_office",
  "direction",
  "administrateur",
]);
const FICHIERS_AUTORISES = [/\/src\/lib\/authz\/permissions\.ts$/];
const RECHERCHES = new Set(["includes", "indexOf", "lastIndexOf"]);

/** @type {import("eslint").Rule.RuleModule} */
export const pasDeNomDeRole = {
  meta: {
    type: "problem",
    docs: { description: "Décider d'un droit par permission, jamais par nom de rôle." },
    schema: [],
    messages: {
      nomDeRole:
        "Nom de rôle « {{code}} » dans le code : vérifier une permission (decider, app_a_permission) ou un périmètre, pas un rôle.",
      rechercheRole:
        "Recherche d'un rôle par son nom : vérifier une permission (decider, app_a_permission) ou un périmètre, pas un rôle.",
    },
  },
  create(context) {
    const fichier = context.filename.replace(/\\/g, "/");
    if (FICHIERS_AUTORISES.some((r) => r.test(fichier))) {
      return {};
    }
    const verifier = (node, valeur) => {
      if (typeof valeur === "string" && CODES_ROLES_VISES.has(valeur)) {
        context.report({ node, messageId: "nomDeRole", data: { code: valeur } });
      }
    };
    return {
      Literal(node) {
        verifier(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0) {
          verifier(node, node.quasis[0]?.value.cooked);
        }
      },
      CallExpression(node) {
        const appel = node.callee;
        if (
          appel.type === "MemberExpression" &&
          appel.property.type === "Identifier" &&
          RECHERCHES.has(appel.property.name)
        ) {
          const liste = appel.object;
          const nom =
            liste.type === "Identifier"
              ? liste.name
              : liste.type === "MemberExpression" && liste.property.type === "Identifier"
                ? liste.property.name
                : null;
          if (nom === "roles") {
            context.report({ node, messageId: "rechercheRole" });
          }
        }
      },
    };
  },
};

const plugin = { rules: { "pas-de-nom-de-role": pasDeNomDeRole } };
export default plugin;
