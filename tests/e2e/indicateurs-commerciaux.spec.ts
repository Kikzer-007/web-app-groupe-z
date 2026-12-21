import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 5, étape 5.5 : indicateurs commerciaux, tuiles Qualité et Commercial du Cockpit. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("la direction suit les indicateurs commerciaux et le Cockpit commercial", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Indicateurs commerciaux" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Indicateurs commerciaux");
  const synthese = page.getByRole("list", { name: "Synthèse" });
  await expect(synthese).toContainText("Nouveaux prospects");
  await expect(synthese).toContainText("Pipeline pondéré (aujourd'hui)");
  await expect(page.getByRole("table", { name: "Pipeline ouvert par étape" })).toContainText(
    "Pondéré",
  );
  await page.getByLabel("Période", { exact: true }).selectOption("annee");
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(/type=annee/);
  await expect(page.getByRole("table", { name: "Nouveaux prospects par origine" })).toBeVisible();
  await accessible(page);

  await page.goto("/cockpit");
  await expect(page.getByRole("heading", { name: "Commercial", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Qualité", level: 2 })).toBeVisible();
  await expect(page.getByText(/offres? envoyées? attend/)).toBeVisible();
  await accessible(page);
});

test("un courtier n'a pas les indicateurs commerciaux", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(
    page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("link", { name: "Indicateurs commerciaux" }),
  ).toHaveCount(0);
  await page.goto("/indicateurs-commerciaux");
  await expect(page).toHaveURL(/acces-refuse/);
  const reponse = await page.request.get("/api/indicateurs-commerciaux/export?format=csv");
  expect(reponse.status()).toBe(403);
});
