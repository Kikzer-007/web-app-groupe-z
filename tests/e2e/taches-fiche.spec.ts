import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 2, étape 2.1 : fiche d'une tâche, dépendances et déblocage, commentaires. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("une tâche bloquée attend la fin de l'autre ; on la commente et on la modifie depuis sa fiche", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/taches");
  for (const titre of ["Collecter les pièces (e2e 2.1)", "Établir la déclaration (e2e 2.1)"]) {
    await page.getByLabel("Titre de la tâche").fill(titre);
    await page.getByRole("button", { name: "Créer la tâche" }).click();
    await expect(page.getByRole("status")).toHaveText("Tâche créée.");
  }

  // Fiche de la seconde : elle est bloquée par la première.
  await page
    .getByRole("list", { name: "Mes tâches à faire" })
    .getByRole("link", { name: "Établir la déclaration (e2e 2.1)" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Établir la déclaration (e2e 2.1)",
  );
  await accessible(page);
  await page
    .getByLabel("Ajouter une tâche bloquante")
    .selectOption({ label: "Collecter les pièces (e2e 2.1)" });
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Dépendance ajoutée.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("En attente");
  await expect(page.getByRole("list", { name: "Tâches qui bloquent celle-ci" })).toContainText(
    "Collecter les pièces (e2e 2.1)",
  );

  // Commentaire, puis durée prévue.
  await page.getByLabel("Votre commentaire").fill("Attendre le certificat de salaire.");
  await page.getByRole("button", { name: "Commenter" }).click();
  await expect(page.getByRole("status")).toHaveText("Commentaire ajouté.");
  await expect(page.getByRole("list", { name: "Commentaires de la tâche" })).toContainText(
    "Attendre le certificat de salaire.",
  );
  await page.getByLabel("Durée prévue (heures)").fill("1,5");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Tâche enregistrée.");
  await expect(page.getByText("1 h 30")).toBeVisible();
  await accessible(page);

  // Hors de « Mes tâches » tant qu'elle est bloquée.
  await page.goto("/taches");
  await expect(page.getByRole("list", { name: "Mes tâches à faire" })).not.toContainText(
    "Établir la déclaration (e2e 2.1)",
  );
  await expect(
    page.getByRole("list", { name: "Mes tâches en attente d'autres tâches" }),
  ).toContainText("Établir la déclaration (e2e 2.1)");

  // Terminer la tâche bloquante débloque l'autre.
  await page
    .getByRole("button", { name: "Terminer la tâche Collecter les pièces (e2e 2.1)" })
    .click();
  await expect(page.getByRole("status")).toHaveText("Tâche mise à jour.");
  await expect(page.getByRole("list", { name: "Mes tâches à faire" })).toContainText(
    "Établir la déclaration (e2e 2.1)",
  );
  await accessible(page);
});
