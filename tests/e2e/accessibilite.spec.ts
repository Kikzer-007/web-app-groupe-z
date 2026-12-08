import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/** WCAG 2.1 AA : analyse axe-core des écrans de la phase 0, zéro violation tolérée. */
async function verifierAccessibilite(page: Page) {
  const resultats = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(resultats.violations, JSON.stringify(resultats.violations, null, 2)).toEqual([]);
}

test("la page de connexion est accessible", async ({ page }) => {
  await page.goto("/connexion");
  await verifierAccessibilite(page);
});

test("l'accueil, un volet d'entité et la page 403 sont accessibles", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await verifierAccessibilite(page);
  await page.goto("/courtage");
  await verifierAccessibilite(page);
  await page.goto("/fiduciaire");
  await expect(page).toHaveURL(/acces-refuse/);
  await verifierAccessibilite(page);
});

test("le lien d'évitement est le premier élément focalisable", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
});
