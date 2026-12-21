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
  // La carte « Comptes et accès » (distincte de l'annuaire « Collaborateurs » du menu).
  await page
    .getByRole("main")
    .getByRole("link", { name: /^Comptes et accès/ })
    .click();
  await expect(page).toHaveURL(/\/administration\/utilisateurs$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comptes et accès");
  await expect(page.getByRole("row", { name: /Direction Dominique/ })).toBeVisible();

  await page.getByRole("link", { name: "Direction Dominique" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dominique Direction");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Étape 0.4 : l'administrateur n'accorde qu'une permission qu'il détient.
  await page.getByRole("button", { name: "Accorder une permission" }).click();
  const fenetre = page.getByRole("dialog", { name: "Accorder une permission" });
  const choix = fenetre.getByLabel("Permission", { exact: true });
  await expect(choix.locator('option[value="sensibilite.salaire.lire"]')).toHaveCount(0);
  await expect(choix.locator('option[value="role.gerer"]')).toHaveCount(0);

  // Accorder « consulter les synchronisations » avec un motif.
  await choix.selectOption({ value: "sync.lire" });
  await fenetre.getByLabel("Motif").fill("Contrôle des synchronisations pendant les vacances");
  await fenetre.getByRole("button", { name: "Accorder", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Permission « Consulter les ordres externes et les synchronisations » accordée.",
  );
  const liste = page.getByRole("list", { name: "Permissions individuelles accordées" });
  await expect(liste).toContainText("Consulter les ordres externes et les synchronisations");
  await expect(liste).toContainText("Contrôle des synchronisations");
  await expect(liste).toContainText("par Alex Admin");

  // La liste signale la permission supplémentaire.
  await page
    .getByRole("navigation", { name: "Fil d'Ariane" })
    .getByRole("link", { name: "Comptes et accès" })
    .click();
  await expect(page.getByRole("row", { name: /Direction Dominique/ })).toContainText(
    "+1 permission",
  );

  // Retirer.
  await page.getByRole("link", { name: "Direction Dominique" }).click();
  await page
    .getByRole("button", { name: /Retirer la permission « Consulter les ordres externes/ })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Retirer la permission" })
    .click();
  await expect(page.getByRole("status")).toHaveText(
    "Permission « Consulter les ordres externes et les synchronisations » retirée.",
  );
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
