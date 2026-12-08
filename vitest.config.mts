import { defineConfig } from "vitest/config";
import path from "node:path";

const racine = path.dirname(new URL(import.meta.url).pathname);

const commun = {
  resolve: {
    alias: {
      "@": path.resolve(racine, "src"),
      // `server-only` lève une erreur hors d'un composant serveur React ; en test on le neutralise.
      "server-only": path.resolve(racine, "tests/stubs/server-only.ts"),
    },
  },
};

export default defineConfig({
  ...commun,
  test: {
    globals: true,
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/lib/**"],
      reporter: ["text", "lcov"],
    },
    projects: [
      {
        ...commun,
        test: {
          name: "unit",
          globals: true,
          environment: "node",
          include: ["tests/unit/**/*.test.ts", "src/**/*.test.ts"],
        },
      },
      {
        ...commun,
        test: {
          name: "integration",
          globals: true,
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/setup.ts"],
          // Les tests partagent une base : pas de parallélisme entre fichiers.
          fileParallelism: false,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
