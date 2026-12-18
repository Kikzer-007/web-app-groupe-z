import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 2, étape 2.5 : Ma semaine, saisie au quart d'heure et soumission. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("un fiduciaire saisit sa semaine puis la soumet", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");

  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Ma semaine" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ma semaine");
  await accessible(page);

  // Une activité interne et un client.
  await page.getByLabel("Une activité interne").selectOption({ label: "Formation" });
  await page.getByRole("button", { name: "Ajouter l'activité" }).click();
  // Un client sans mandat, par son numéro (client fictif du seed).
  await page.getByLabel("Un client sans mandat (numéro)").fill("Z-000006");
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByRole("rowheader", { name: /Z-000006/ })).toBeVisible();

  const cellules = page.locator("tbody input");
  await expect(cellules.first()).toBeVisible();
  // Aujourd'hui est toujours ouvert : la colonne du jour.
  const jour = await page.evaluate(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const formation = page.getByRole("textbox", {
    name: new RegExp(`^Heures : Formation, .+ ${jour}$`),
  });
  await formation.fill("1,5");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Semaine enregistrée.");
  await expect(page.locator("tfoot")).toContainText("1:30");

  // Un quart d'heure mal saisi : message clair, rien d'écrit.
  await formation.fill("1,1");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("heures au quart d'heure");

  await page.getByRole("button", { name: "Enregistrer et soumettre la semaine" }).click();
  await expect(page.getByRole("status")).toHaveText("Semaine soumise (1 saisie).");
  await expect(
    page.getByRole("textbox", { name: new RegExp(`^Heures : Formation, .+ ${jour}$`) }),
  ).toHaveCount(0);
  await accessible(page);

  await page.getByRole("button", { name: "Retirer la soumission pour corriger" }).click();
  await expect(page.getByRole("status")).toContainText("Soumission retirée");
  await expect(formation).toHaveValue("1,5");
});

test("la direction valide la semaine soumise d'un fiduciaire puis voit les mois", async ({
  page,
  browser,
}) => {
  // Fabien soumet sa semaine (la ligne Formation du test précédent).
  const contexte = await browser.newContext();
  const fabien = await contexte.newPage();
  await seConnecter(fabien, "fiduciaire@groupe-z.test");
  await attendreAccueil(fabien, "Fabien");
  await fabien.goto("/temps");
  await fabien.getByRole("button", { name: "Enregistrer et soumettre la semaine" }).click();
  await expect(fabien.getByRole("status")).toHaveText(/^Semaine soumise/);

  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/temps/validation");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Heures à valider");
  await expect(page.getByText("Fabien Fiduciaire").first()).toBeVisible();
  await accessible(page);

  // Refus sans motif : message clair.
  await page.getByRole("button", { name: "Refuser les heures cochées" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Indiquez le motif du refus.");
  await page.getByRole("button", { name: "Valider les heures cochées" }).click();
  await expect(page.getByRole("status")).toHaveText(/saisies? validées?\.$/);
  await expect(page.getByText("Aucune heure à valider.")).toBeVisible();

  // Fabien voit ses heures validées, en lecture seule.
  await fabien.goto("/temps");
  await expect(fabien.getByText("Heures validées")).toBeVisible();
  await contexte.close();

  await page
    .getByRole("navigation", { name: "Temps" })
    .getByRole("link", { name: "Mois et export" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mois et export des temps");
  await expect(page.getByRole("table", { name: "État des mois récents" })).toBeVisible();
  await accessible(page);
});
