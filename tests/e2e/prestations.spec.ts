import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * FMS lot 1 : catalogue des prestations (Mandats → Prestations) et
 * correspondance des anciens services. La direction le tient ; la
 * fiduciaire le consulte.
 */

const sansViolation = async (page: Page) => {
  await page.mouse.move(0, 0);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
};
const confirmation = (page: Page, texte: string) =>
  expect(page.getByRole("main").getByRole("status")).toHaveText(texte);

test("la direction ajoute, classe et désactive une prestation, puis règle la correspondance", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.getByRole("link", { name: "Mandats" }).first().click();
  await page
    .getByRole("navigation", { name: "Sections des mandats" })
    .getByRole("link", { name: "Prestations" })
    .click();
  await page.waitForURL(/\/mandats\/prestations/);
  await expect(page.getByRole("list", { name: "Prestations : Comptabilité" })).toContainText(
    "Tenue de comptabilité",
  );
  await sansViolation(page);

  // Nouvelle prestation dans une nouvelle famille.
  await page.getByText("Nouvelle prestation").click();
  await page.locator("#prestation-nouvelle-code").fill("conseil_succession");
  await page.locator("#prestation-nouvelle-libelle").fill("Conseil en succession");
  await page.locator("#prestation-nouvelle-famille").fill("Conseil");
  await page.locator("#prestation-nouvelle-description").fill("Planification successorale.");
  await page.locator("#prestation-nouvelle-periodicite").selectOption("annuelle");
  await page.locator("#prestation-nouvelle-tarif").fill("210,50");
  await page.getByRole("button", { name: "Ajouter la prestation" }).click();
  await confirmation(page, "Prestation enregistrée.");
  const conseil = page.getByRole("list", { name: "Prestations : Conseil" });
  await expect(conseil).toContainText("Conseil en succession");
  await expect(conseil).toContainText("CHF 210.50");
  await expect(conseil).toContainText("Annuelle");
  await expect(conseil).toContainText("Planification successorale.");

  // Correspondance : « Conseil » devient aussi cette prestation.
  const service = page.getByRole("group", { name: "Conseil", exact: true });
  await service.getByLabel("Conseil en succession").check();
  await page.getByRole("button", { name: "Enregistrer la correspondance de Conseil" }).click();
  await confirmation(page, "Correspondance enregistrée.");
  await expect(
    page.getByRole("group", { name: "Conseil", exact: true }).getByLabel("Conseil en succession"),
  ).toBeChecked();

  // Désactiver : elle reste listée, marquée « Désactivée ».
  const ligne = page
    .getByRole("list", { name: "Prestations : Conseil" })
    .getByRole("listitem")
    .filter({ hasText: "Conseil en succession" });
  await ligne.getByText("Modifier").click();
  await ligne.getByLabel("Active").uncheck();
  await ligne.getByRole("button", { name: "Enregistrer la prestation" }).click();
  await confirmation(page, "Prestation enregistrée.");
  await expect(
    page.getByRole("list", { name: "Prestations : Conseil" }).getByRole("listitem"),
  ).toContainText("Désactivée");

  // Un code déjà pris est refusé.
  await page.getByText("Nouvelle prestation").click();
  await page.locator("#prestation-nouvelle-code").fill("conseil_succession");
  await page.locator("#prestation-nouvelle-libelle").fill("Doublon");
  await page.getByRole("button", { name: "Ajouter la prestation" }).click();
  await expect(
    page
      .getByRole("main")
      .getByRole("alert")
      .filter({ hasText: "Ce code de prestation existe déjà." }),
  ).toBeVisible();
});

test("la fiduciaire consulte le catalogue sans le modifier ; le courtier ne l'ouvre pas", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/mandats/prestations");
  await expect(page.getByRole("list", { name: "Prestations : Comptabilité" })).toBeVisible();
  await expect(page.getByText("Nouvelle prestation")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Enregistrer/ })).toHaveCount(0);

  const contexte = await browser.newContext();
  const courtier = await contexte.newPage();
  await seConnecter(courtier, "courtier@groupe-z.test");
  await attendreAccueil(courtier, "Claire");
  await courtier.goto("/mandats/prestations");
  await expect(courtier).toHaveURL(/acces-refuse/);
  await contexte.close();
});
