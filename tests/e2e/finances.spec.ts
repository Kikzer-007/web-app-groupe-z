import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 3, étape 3.0 : budgets des mandats (onglet Finances, liste, export). */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("la direction tient le budget d'un mandat et le retrouve dans la liste", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");

  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Finances internes" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Budgets des mandats");
  await accessible(page);
  const export_ = await page.request.get(
    `/api/finances/budgets/export?annee=${new Date().getFullYear()}`,
  );
  expect(export_.status()).toBe(200);
  expect(await export_.text()).toContain("Honoraires prévus");

  // Le premier mandat budgété, onglet Finances.
  await page.getByRole("table").getByRole("link").first().click();
  await expect(page.getByRole("link", { name: "Finances", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText(/^Budget \d{4}$/)).toBeVisible();
  await accessible(page);

  // Une ligne pour tout le mandat, puis sa modification et sa suppression.
  await page.getByLabel("Prestation").selectOption({ label: "Tout le mandat" });
  await page.getByLabel("Honoraires prévus (CHF)").last().fill("1'250");
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(messages(page)).toHaveText("Ligne de budget ajoutée.");
  const ligne = page.getByRole("form", { name: /: Tout le mandat$/ });
  await expect(ligne.getByLabel("Honoraires prévus (CHF)")).toHaveValue("1250");
  await ligne.getByLabel("Heures").fill("1,1");
  await ligne.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Heures au quart d'heure, par exemple 40, 12,5 ou 12:30.",
  );
  await ligne.getByLabel("Heures").fill("10");
  await ligne.getByRole("button", { name: "Enregistrer" }).click();
  await expect(messages(page)).toHaveText("Ligne de budget modifiée.");
  await page
    .getByRole("form", { name: /: Tout le mandat$/ })
    .getByRole("button", { name: "Supprimer" })
    .click();
  await expect(messages(page)).toHaveText("Ligne de budget supprimée.");
});

test("un courtier n'a ni le menu ni la liste des budgets", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(
    page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("link", { name: "Finances internes" }),
  ).toHaveCount(0);
  await page.goto("/finances/budgets");
  await expect(page).toHaveURL(/acces-refuse/);
});
