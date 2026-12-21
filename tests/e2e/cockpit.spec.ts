import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 4, étape 4.0 : carte « Ma capacité » et jours fériés. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("un fiduciaire voit sa capacité à l'accueil ; un courtier non", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await expect(page.getByText("Ma capacité", { exact: true })).toBeVisible();
  await expect(page.getByText("Cette semaine", { exact: true })).toBeVisible();
  await expect(page.getByText("Taux productif", { exact: true })).toBeVisible();
  await expect(page.getByText("cible 75 %")).toBeVisible();
  await expect(page.getByRole("meter", { name: "Heures saisies cette semaine" })).toBeVisible();
  await accessible(page);
  // Un fiduciaire ne tient pas les jours fériés.
  expect((await page.request.get("/administration/jours-feries")).url()).toMatch(/acces-refuse/);

  await page.context().clearCookies();
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByText("Ma capacité", { exact: true })).toHaveCount(0);
});

test("la direction tient les jours fériés", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Jours fériés" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jours fériés");
  // Le seed a chargé l'année en cours ; l'année suivante s'ajoute d'un clic, sans doublon.
  const annee = new Date().getUTCFullYear() + 1;
  await page.getByRole("link", { name: String(annee), exact: true }).click();
  await page.getByRole("button", { name: `Ajouter les jours fériés vaudois ${annee}` }).click();
  await expect(messages(page)).toHaveText(/jour\(s\) férié\(s\) vaudois ajouté\(s\)/);
  await expect(page.getByRole("cell", { name: "Lundi du Jeûne fédéral" })).toBeVisible();
  await accessible(page);

  const ajout = page.getByRole("form", { name: "Ajouter un jour férié" });
  await ajout.getByLabel("Date").fill(`${annee}-12-31`);
  await ajout.getByLabel("Libellé").fill("Fermeture de fin d'année (exemple)");
  await ajout.getByRole("button", { name: "Ajouter" }).click();
  await expect(messages(page)).toHaveText("Jour férié ajouté.");
  await ajout.getByLabel("Date").fill(`${annee}-12-31`);
  await ajout.getByLabel("Libellé").fill("Doublon");
  await ajout.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Ce jour férié existe déjà pour ce canton.",
  );
  await page.getByText("Modifier", { exact: true }).last().click();
  await page.getByRole("button", { name: "Supprimer Fermeture de fin d'année (exemple)" }).click();
  await expect(messages(page)).toHaveText("Jour férié supprimé.");
});
