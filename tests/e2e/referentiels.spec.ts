import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 0, étape 0.6 : écran Référentiels (équipes, prestations, niveaux). */

const sansViolation = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("la direction ajoute puis modifie une prestation", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.getByRole("link", { name: "Référentiels" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Référentiels");
  await expect(page.getByRole("list", { name: "Équipes" })).toContainText("Comptabilité PME");
  await expect(page.getByRole("list", { name: "Niveaux de compétence" })).toContainText(
    "Peut contrôler",
  );
  await sansViolation(page);

  await page.locator("#prestation-nouvelle-code").fill("conseil_succession");
  await page.locator("#prestation-nouvelle-libelle").fill("Conseil en succession");
  await page.locator("#prestation-nouvelle-entite").selectOption("fiduciaire");
  await page.locator("#prestation-nouvelle-tarif").fill("210,50");
  await page.getByRole("button", { name: "Ajouter la prestation" }).click();
  await expect(page.getByRole("status")).toHaveText("Enregistré.");
  const prestations = page.getByRole("list", { name: "Prestations" });
  await expect(prestations).toContainText("Conseil en succession");
  await expect(prestations).toContainText("CHF 210.50");

  // Désactiver la prestation : elle reste listée, marquée « Désactivé ».
  const ligne = prestations.getByRole("listitem").filter({ hasText: "Conseil en succession" });
  await ligne.getByText("Modifier").click();
  await ligne.getByLabel("Actif").uncheck();
  await ligne.getByRole("button", { name: "Enregistrer la prestation" }).click();
  await expect(page.getByRole("status")).toHaveText("Enregistré.");
  await expect(
    prestations.getByRole("listitem").filter({ hasText: "Conseil en succession" }),
  ).toContainText("Désactivé");

  // Un code déjà pris est refusé avec un message.
  await page.locator("#prestation-nouvelle-code").fill("conseil_succession");
  await page.locator("#prestation-nouvelle-libelle").fill("Doublon");
  await page.getByRole("button", { name: "Ajouter la prestation" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Ce code de prestation existe déjà." }),
  ).toBeVisible();
});

test("une courtière n'ouvre pas les référentiels", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByRole("link", { name: "Référentiels" })).toHaveCount(0);
  await page.goto("/administration/referentiels");
  await expect(page).toHaveURL(/acces-refuse\?permission=referentiel\.gerer/);
});
