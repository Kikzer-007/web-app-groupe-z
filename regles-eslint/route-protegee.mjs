/**
 * Règle ESLint locale : toute route API (src/app/api/**\/route.ts) doit être
 * protégée par `withAuthz` (collaborateur connecté), `withServiceToken`
 * (Windmill) ou `withCronSecret` (planificateur Vercel), sauf la liste blanche ci-dessous.
 */
const LISTE_BLANCHE = [/\/api\/auth\/\[\.\.\.all\]\/route\.ts$/, /\/api\/health\/route\.ts$/];
const MODULES_PROTECTION = new Set(["@/lib/authz", "@/lib/integration"]);
const FONCTIONS_PROTECTION = new Set(["withAuthz", "withServiceToken", "withCronSecret"]);

/** @type {import("eslint").Rule.RuleModule} */
export const routeProtegee = {
  meta: {
    type: "problem",
    docs: { description: "Les routes API doivent passer par withAuthz ou withServiceToken." },
    schema: [],
    messages: {
      nonProtegee:
        "Route API sans protection : envelopper les handlers avec withAuthz (@/lib/authz), withServiceToken ou withCronSecret (@/lib/integration), ou l'ajouter à la liste blanche de regles-eslint/route-protegee.mjs.",
    },
  },
  create(context) {
    const fichier = context.filename.replace(/\\/g, "/");
    if (
      !/\/src\/app\/api\/.*\/route\.ts$/.test(fichier) ||
      LISTE_BLANCHE.some((r) => r.test(fichier))
    ) {
      return {};
    }
    let protegee = false;
    return {
      ImportDeclaration(node) {
        if (
          MODULES_PROTECTION.has(String(node.source.value)) &&
          node.specifiers.some(
            (s) =>
              s.type === "ImportSpecifier" &&
              FONCTIONS_PROTECTION.has(s.imported.name ?? s.imported.value),
          )
        ) {
          protegee = true;
        }
      },
      "Program:exit"(node) {
        if (!protegee) {
          context.report({ node, messageId: "nonProtegee" });
        }
      },
    };
  },
};

const plugin = { rules: { "route-protegee": routeProtegee } };
export default plugin;
