import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 5, étape 5.0 : listes de contrôle et contrôle à quatre yeux. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("la direction tient les listes de contrôle", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Listes de contrôle" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Listes de contrôle");
  await expect(page.getByRole("heading", { name: "Bouclement annuel (exemple)" })).toBeVisible();
  const ajout = page.getByRole("form", { name: "Ajouter un point à Décompte TVA (exemple)" });
  await ajout.getByLabel("Nouveau point").fill("Le décompte est signé (exemple)");
  await ajout.getByRole("button", { name: "Ajouter le point" }).click();
  await expect(messages(page)).toHaveText("Point enregistré.");
  await expect(page.getByText("Le décompte est signé (exemple)")).toBeVisible();
  await accessible(page);
});

test("contrôle à quatre yeux : l'auteur attend, la direction valide, l'auteur termine", async ({
  page,
}) => {
  // L'auteur : la tâche ne se termine pas, il ne peut pas se contrôler.
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/taches");
  await page.getByRole("link", { name: "Comptes annuels à établir (exemple)" }).first().click();
  await page.waitForURL(/\/taches\/[0-9a-f-]{36}/);
  const fiche = page.url();
  await expect(page.getByRole("button", { name: "Terminer" })).toBeDisabled();
  await expect(page.getByText("Contrôle demandé", { exact: true })).toBeVisible();
  await expect(page.getByRole("form", { name: "Contrôler la tâche" })).toHaveCount(0);
  await accessible(page);

  // La direction contrôle : chaque point répondu, puis « Valider ».
  await page.context().clearCookies();
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto(fiche);
  const formulaire = page.getByRole("form", { name: "Contrôler la tâche" });
  const points = formulaire.getByRole("group").filter({ has: page.getByRole("radio") });
  for (const point of await points.all()) {
    if ((await point.getByRole("radio").count()) === 3) {
      await point.getByRole("radio", { name: "Conforme", exact: true }).check();
    }
  }
  await accessible(page);
  await formulaire.getByRole("button", { name: "Valider" }).click();
  await expect(messages(page)).toHaveText("Contrôle enregistré.");
  await expect(page.getByText("Contrôle validé", { exact: true })).toBeVisible();

  // L'auteur termine.
  await page.context().clearCookies();
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto(fiche);
  await page.getByRole("button", { name: "Terminer" }).click();
  await expect(messages(page)).toHaveText("Tâche mise à jour.");
});
