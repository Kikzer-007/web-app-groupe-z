import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 5, étape 5.3 : prospects, de la saisie à l'ouverture du client. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("le courtier saisit un prospect, lui ouvre une opportunité, puis ouvre le client", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Prospects" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prospects");
  await expect(page.getByRole("table", { name: "Mes prospects" })).toContainText("Julien Morand");
  await accessible(page);

  // Saisie : données minimales, l'origine est obligatoire.
  const nom = `Carrosserie E2E ${Date.now()} SA`;
  await page.getByText("Nouveau prospect", { exact: true }).click();
  const saisie = page.getByRole("form", { name: "Nouveau prospect" });
  await saisie.getByLabel("Raison sociale (société)").fill(nom);
  await saisie.getByLabel("Personne de contact (société)").fill("Nora Exemple");
  await saisie.getByLabel("Localité").fill("Yverdon");
  await saisie.getByLabel("Origine").selectOption({ label: "Salon ou événement" });
  await saisie.getByLabel("Prochaine action").fill("Envoyer une offre");
  await saisie.getByRole("button", { name: "Créer le prospect" }).click();
  await expect(messages(page)).toHaveText("Prospect créé.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nom);
  await accessible(page);

  // Nouvelle opportunité : le prospect passe « en contact ».
  await page.getByText("Nouvelle opportunité", { exact: true }).click();
  const opportunite = page.getByRole("form", { name: "Nouvelle opportunité" });
  await opportunite.getByLabel("Service").selectOption({ label: "Assurances de choses" });
  await opportunite.getByLabel("Titre").fill("Flotte de véhicules");
  await opportunite.getByRole("button", { name: "Créer l'opportunité" }).click();
  await expect(messages(page)).toHaveText("Opportunité créée.");
  await expect(page.getByRole("list", { name: "Opportunités du prospect" })).toContainText(
    "Flotte de véhicules",
  );

  // Signature : on ouvre le client depuis le prospect, formulaire prérempli.
  await page.getByRole("link", { name: "Ouvrir le client" }).click();
  await expect(page.getByRole("note")).toContainText(`Conversion du prospect ${nom}`);
  await expect(page.getByLabel("Raison sociale", { exact: false })).toHaveValue(nom);
  await expect(page.getByRole("checkbox", { name: /^Courtage/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /Le client a été informé/ }).check();
  await page.getByRole("button", { name: "Ouvrir le client" }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\?ouvert=1$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nom);

  // Le prospect est converti, son opportunité est passée au client.
  await page.goto("/prospects?vue=mes&etat=convertis");
  await page.getByRole("link", { name: nom }).click();
  await expect(page.getByRole("note")).toContainText("Converti le");
  await expect(page.getByRole("link", { name: "Ouvrir le client" })).toHaveCount(0);
  await page.goto("/pipeline");
  const carte = page.getByRole("listitem").filter({ hasText: "Flotte de véhicules" }).first();
  await expect(carte.getByRole("link", { name: nom })).toBeVisible();
});
