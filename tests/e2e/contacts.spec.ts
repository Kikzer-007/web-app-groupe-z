import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * FMS lot 1, étape 1.7 : bloc « Contacts » de la fiche client. Un courtier
 * ajoute un contact et lie la fiduciaire précédente (contact fictif du seed,
 * déjà lié à Z-000007) ; la fiduciaire voit les mêmes contacts.
 */

async function ouvrirClient(page: Page, numero: string) {
  await page.goto(`/clients?q=${numero}`);
  await page.getByRole("table").getByRole("link").first().click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}/);
}

const contacts = (page: Page) => page.getByRole("list", { name: "Contacts du client" });
const confirmation = (page: Page, texte: string) =>
  expect(page.getByRole("main").getByRole("status")).toHaveText(texte);

test("un courtier ajoute et lie des contacts ; la fiduciaire les voit", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await ouvrirClient(page, "Z-000006");
  await expect(contacts(page)).toContainText("Noémie Brélaz");

  // Nouveau contact, principal.
  // Fenêtre guidée en trois étapes ; le nom est exigé avant d'avancer.
  await page.getByRole("button", { name: "Ajouter un contact" }).click();
  const nouveau = page.getByRole("dialog", { name: /Nouveau contact/ });
  await expect(nouveau).toContainText("Étape 1 sur 3");
  await nouveau.getByLabel("Prénom").fill("Amélie");
  await nouveau.getByRole("button", { name: "Continuer" }).click();
  await expect(nouveau).toContainText("Étape 1 sur 3");
  await nouveau.getByLabel("Nom", { exact: true }).fill("Exemple");
  await nouveau.getByRole("button", { name: "Continuer" }).click();
  await nouveau.getByLabel("E-mail").fill("amelie.exemple@exemple-fictif.test");
  await nouveau.getByRole("button", { name: "Continuer" }).click();
  await nouveau.getByLabel("Rôle pour ce client").selectOption("direction");
  await nouveau.getByLabel("Contact principal").check();
  expect(
    (
      await new AxeBuilder({ page })
        .include("dialog")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await nouveau.getByRole("button", { name: "Ajouter le contact" }).click();
  await confirmation(page, "Contact ajouté.");
  const amelie = contacts(page).getByRole("listitem").filter({ hasText: "Amélie Exemple" });
  await expect(amelie).toContainText("Contact principal");
  await expect(amelie).toContainText("Direction");

  // Lier un contact existant (Lukas Imhof, contact de Z-000008) : recherche dans une
  // fenêtre, qui se rouvre avec les résultats après le rechargement.
  await page.getByRole("button", { name: "Lier un contact existant" }).click();
  let lier = page.getByRole("dialog", { name: "Lier un contact existant" });
  await lier.getByLabel("Nom ou e-mail du contact").fill("Imhof");
  await lier.getByRole("button", { name: "Chercher" }).click();
  await page.waitForURL(/contact=Imhof/);
  lier = page.getByRole("dialog", { name: "Lier un contact existant" });
  await lier.getByRole("button", { name: "Lier Lukas Imhof" }).click();
  await confirmation(page, "Contact lié.");
  await expect(
    contacts(page).getByRole("listitem").filter({ hasText: "Lukas Imhof" }),
  ).toContainText("Aussi contact de");

  await page.mouse.move(0, 0);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Principal ailleurs, puis retrait.
  await page.getByRole("button", { name: "Principal : Noémie Brélaz" }).click();
  await confirmation(page, "Contact principal défini.");
  await expect(
    contacts(page).getByRole("listitem").filter({ hasText: "Amélie Exemple" }),
  ).not.toContainText("Contact principal");
  await page.getByRole("button", { name: "Retirer Lukas Imhof" }).click();
  await page
    .getByRole("alertdialog", { name: "Retirer ce contact de la fiche ?" })
    .getByRole("button", { name: "Retirer le contact" })
    .click();
  await confirmation(page, "Contact retiré de la fiche.");
  await expect(contacts(page)).not.toContainText("Lukas Imhof");

  // Même fiche vue par la fiduciaire.
  const contexte = await browser.newContext();
  const fiduciaire = await contexte.newPage();
  await seConnecter(fiduciaire, "fiduciaire@groupe-z.test");
  await attendreAccueil(fiduciaire, "Fabien");
  await ouvrirClient(fiduciaire, "Z-000006");
  await expect(contacts(fiduciaire)).toContainText("Amélie Exemple");
  await expect(contacts(fiduciaire)).toContainText("Noémie Brélaz");
  await contexte.close();
});
