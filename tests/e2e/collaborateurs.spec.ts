import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 0, étape 0.7 : annuaire, fiche collaborateur, compétences (écran 8). */

const sansViolation = async (page: Page) => {
  // La souris restée sur un bouton cliqué l'éclaircit (survol) : on l'écarte.
  await page.mouse.move(0, 0);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
};

test("la responsable d'équipe voit le taux et l'absence, jamais le motif ni le coût", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.getByRole("link", { name: "Collaborateurs" }).first().click();
  const annuaire = page.getByRole("table", { name: "Annuaire des collaborateurs" });
  await expect(annuaire.getByRole("row", { name: /Hottinguer Tomás/ })).toContainText("Absent");
  // Annuaire par entité : pas les fiduciaires.
  await expect(annuaire.getByRole("row", { name: /Beyeler Lucas/ })).toHaveCount(0);
  await sansViolation(page);

  await annuaire.getByRole("link", { name: "Hottinguer Tomás" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tomás Hottinguer");
  await expect(page.locator("#rh")).toContainText("Taux d'activité : 80 %");
  await expect(page.locator("#absences")).toContainText("le motif n'est pas affiché");
  await expect(page.getByText("Maladie")).toHaveCount(0);
  await expect(page.locator("#cout")).toHaveCount(0);
  await sansViolation(page);

  // Elle évalue la compétence de son collaborateur.
  await page.getByLabel("Niveau : Analyse du portefeuille d'assurances").selectOption({
    label: "Autonome",
  });
  await page
    .getByRole("button", { name: "Enregistrer le niveau : Analyse du portefeuille d'assurances" })
    .click();
  await expect(page.getByRole("status")).toHaveText("Enregistré.");
  await expect(page.getByLabel("Niveau : Analyse du portefeuille d'assurances")).toHaveValue(/.+/);
});

test("la direction tient la fiche, les absences et le coût horaire", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/collaborateurs");
  await page.getByRole("link", { name: "Beyeler Lucas" }).click();
  await expect(page.locator("#cout")).toContainText("CHF 78.00");

  await page.getByLabel("Fonction").fill("Comptable senior");
  await page.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(page.getByRole("status")).toHaveText("Enregistré.");
  await expect(page.getByText(/Comptable senior · Comptabilité PME/)).toBeVisible();

  await page.locator("#absence-du").fill("2027-03-01");
  await page.locator("#absence-au").fill("2027-03-03");
  await page.locator("#absence-type").selectOption("formation");
  await page.getByRole("button", { name: "Ajouter l'absence" }).click();
  await expect(page.getByRole("status")).toHaveText("Enregistré.");
  await expect(page.getByRole("list", { name: "Absences" })).toContainText(
    "Du 01.03.2027 au 03.03.2027 · Formation",
  );

  await page.locator("#cout-valeur").fill("82.50");
  await page.locator("#cout-du").fill("2027-01-01");
  await page.locator("#cout-motif").fill("Révision annuelle");
  await page.getByRole("button", { name: "Ajouter le coût" }).click();
  await expect(page.getByRole("status")).toHaveText("Enregistré.");
  await expect(page.getByRole("list", { name: "Historique des coûts horaires" })).toContainText(
    "CHF 82.50 du 01.01.2027",
  );
  await sansViolation(page);

  await page.goto("/collaborateurs/competences?entite=fiduciaire");
  const matrice = page.getByRole("table", { name: "Matrice des compétences" });
  await expect(matrice.getByRole("row", { name: /Beyeler Lucas/ })).toContainText("Autonome");
  await sansViolation(page);
});
