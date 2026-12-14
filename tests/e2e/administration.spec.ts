import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 1, étape 1b : l'administrateur gère les collaborateurs et accorde une
 * permission individuelle ; un autre rôle n'ouvre pas l'administration.
 */

test("un administrateur accorde puis retire une permission individuelle", async ({ page }) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");

  await page.getByRole("link", { name: "Administration" }).click();
  await page.getByRole("link", { name: "Collaborateurs" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Collaborateurs");
  await expect(page.getByRole("row", { name: /Direction Dominique/ })).toBeVisible();

  await page.getByRole("link", { name: "Direction Dominique" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dominique Direction");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Accorder « données sensibles : salaires » avec un motif.
  await page
    .getByLabel("Permission", { exact: true })
    .selectOption({ value: "sensibilite.salaire.lire" });
  await page
    .getByLabel("Motif")
    .fill("Contrôle des décomptes pendant les vacances de la fiduciaire");
  await page.getByRole("button", { name: "Accorder" }).click();
  await expect(page.getByRole("status")).toHaveText("Permission accordée.");
  const liste = page.getByRole("list", { name: "Permissions individuelles accordées" });
  await expect(liste).toContainText("Données sensibles : salaires");
  await expect(liste).toContainText("Contrôle des décomptes");
  await expect(liste).toContainText("par Alex Admin");

  // La liste signale la permission supplémentaire.
  await page.getByRole("link", { name: "Collaborateurs" }).click();
  await expect(page.getByRole("row", { name: /Direction Dominique/ })).toContainText(
    "+1 permission",
  );

  // Retirer.
  await page.getByRole("link", { name: "Direction Dominique" }).click();
  await page
    .getByRole("button", { name: /Retirer la permission sensibilite\.salaire\.lire/ })
    .click();
  await expect(page.getByRole("status")).toHaveText("Permission retirée.");
  await expect(page.getByText("Aucune permission individuelle.")).toBeVisible();
});

test("un administrateur ne peut pas désactiver son propre compte", async ({ page }) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await page.goto("/administration/utilisateurs");
  await page.getByRole("link", { name: "Admin Alex" }).click();
  await expect(page.getByLabel("Compte actif")).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: "Administrateur" })).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: "Administrateur" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Enregistrer le compte" })).toBeDisabled();
});

test("la direction n'ouvre pas l'administration des collaborateurs", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/administration/utilisateurs");
  await expect(page).toHaveURL(/\/acces-refuse\?permission=utilisateur\.gerer/);
});
