import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de bout en bout.
 *
 *   npm run test:e2e        (charge .env.test : base groupez_test, fournisseur OIDC fictif)
 *
 * Deux serveurs sont lancés : le serveur OIDC fictif (port 9400) et l'application
 * (port 3100, build de production). Le global setup applique les migrations et le
 * seed sur la base de test.
 */
const port = Number(new URL(process.env["APP_URL"] ?? "http://localhost:3100").port || 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? [["github"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  use: {
    baseURL,
    trace: "off",
    locale: "fr-CH",
    timezoneId: "Europe/Zurich",
    ...devices["Desktop Chrome"],
    // Dans l'environnement de développement cloud, Chromium est préinstallé ailleurs.
    launchOptions: process.env["PW_CHROMIUM"] ? { executablePath: process.env["PW_CHROMIUM"] } : {},
  },
  webServer: [
    {
      command: "npx tsx scripts/oidc-mock.ts",
      url: "http://localhost:9400/.well-known/openid-configuration",
      reuseExistingServer: !process.env["CI"],
      timeout: 30_000,
    },
    {
      command: `npx next start -p ${port}`,
      url: `${baseURL}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
