import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 0, étape 0.6 : écran Référentiels (équipes, niveaux ; lien vers les prestations). */

const sansViolation = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("la direction ouvre les référentiels ; les prestations sont dans Mandats", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.getByRole("link", { name: "Référentiels" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Référentiels");
  await expect(page.getByRole("list", { name: "Équipes" })).toContainText("Comptabilité PME");
  await expect(page.getByRole("list", { name: "Niveaux de compétence" })).toContainText(
    "Peut contrôler",
  );
  await sansViolation(page);
  await page.getByRole("link", { name: "Ouvrir le catalogue des prestations" }).click();
  await page.waitForURL(/\/mandats\/prestations/);
});

test("une courtière n'ouvre pas les référentiels", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByRole("link", { name: "Référentiels" })).toHaveCount(0);
  await page.goto("/administration/referentiels");
  await expect(page).toHaveURL(/acces-refuse\?permission=referentiel\.gerer/);
});
