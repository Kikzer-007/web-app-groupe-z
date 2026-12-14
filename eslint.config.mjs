import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";
import reglesLocales from "./regles-eslint/route-protegee.mjs";
import reglesRoles from "./regles-eslint/pas-de-nom-de-role.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    rules: {
      // Accessibilité : les règles jsx-a11y livrées par eslint-config-next
      // passent de "warn" à "error" et sont complétées.
      "jsx-a11y/alt-text": "error",
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-proptypes": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/role-supports-aria-props": "error",
      "jsx-a11y/anchor-has-content": "error",
      "jsx-a11y/click-events-have-key-events": "error",
      "jsx-a11y/no-static-element-interactions": "error",
      "jsx-a11y/label-has-associated-control": "error",
      "jsx-a11y/no-autofocus": "warn",
      // Rigueur TypeScript
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always"],
    },
  },
  {
    // Le client Prisma brut ne s'utilise que dans la couche d'accès aux données :
    // ailleurs, passer par dbPour() / transactionPour() qui posent le contexte RLS.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/db/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/db/client",
              message: "Utiliser dbPour() ou transactionPour() depuis @/lib/db.",
            },
          ],
          patterns: [
            {
              group: ["@/generated/prisma/client", "**/generated/prisma/client"],
              message:
                "Importer PrismaClient hors de src/lib/db est interdit (contexte RLS et audit). Les types et enums restent autorisés via @/generated/prisma/enums.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/app/api/**/route.ts"],
    plugins: { groupez: reglesLocales },
    rules: { "groupez/route-protegee": "error" },
  },
  {
    // FMS, lot 0, étape 0.3 : un droit se décide par permission ou périmètre,
    // jamais par le nom d'un rôle (les rôles sont administrables en base).
    files: ["src/**/*.{ts,tsx}"],
    plugins: { roles: reglesRoles },
    rules: { "roles/pas-de-nom-de-role": "error" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    "src/generated/**",
  ]),
]);

export default eslintConfig;
