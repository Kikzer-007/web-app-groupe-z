import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** Phase 1, étape 5 : consentement papier (création, PDF, signature, révocation). */

async function ouvrirPremiereFiche(page: Page): Promise<string> {
  await page.goto("/clients?tri=numero");
  const premiere = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .first();
  const nom = (await premiere.getByRole("link").textContent())?.trim() ?? "";
  await premiere.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nom);
  return page.url();
}

test("un courtier crée un consentement, imprime le PDF, enregistre la signature puis la révocation", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  const url = await ouvrirPremiereFiche(page);
  // Bloc « Consentement » de l'en-tête de la fiche (dt + dd).
  const enTete = page.locator("dt", { hasText: /^Consentement$/ }).locator("xpath=..");
  await expect(enTete).toContainText("Aucun consentement");

  // Création depuis l'onglet Consentements.
  await page
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Confidentialité" })
    .click();
  await page.getByRole("link", { name: "Consentements", exact: true }).click();
  await page.getByRole("button", { name: "Nouveau consentement" }).click();
  const nouveau = page.getByRole("dialog", { name: "Nouveau consentement" });
  await nouveau.getByLabel("Texte").selectOption("traitement_donnees");
  await nouveau.getByRole("button", { name: "Créer le consentement" }).click();
  await expect(page.getByRole("status")).toContainText("Consentement créé");
  const liste = page.getByRole("list", { name: "Consentements" });
  await expect(liste).toContainText("Traitement des données personnelles");
  await expect(liste).toContainText("À signer");
  await expect(enTete).toContainText("À signer · v1");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // PDF imprimable : même session (cookies du contexte), protégé, journalisé.
  const lienPdf = liste.getByRole("link", { name: /Imprimer le PDF/ });
  const hrefPdf = (await lienPdf.getAttribute("href")) ?? "";
  expect(hrefPdf).toMatch(/\/api\/clients\/[0-9a-f-]+\/consentements\/[0-9a-f-]+\/pdf$/);
  const reponse = await page.request.get(hrefPdf);
  expect(reponse.status()).toBe(200);
  expect(reponse.headers()["content-type"]).toBe("application/pdf");
  expect(reponse.headers()["content-disposition"]).toMatch(/^inline; filename="consentement-Z-/);
  expect((await reponse.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
  await page.reload();
  await expect(liste).toContainText("imprimé le");

  // Signature sur papier enregistrée (date du jour proposée).
  await page.getByRole("button", { name: /Enregistrer la signature/ }).click();
  await expect(page.getByRole("status")).toHaveText("Signature enregistrée.");
  await expect(liste).toContainText("Signé");
  await expect(enTete).toContainText(/Signé · v1 · \d{2}\.\d{2}\.\d{4}/);
  // Le texte signé n'est plus proposé ; les autres textes le restent.
  await page.getByRole("button", { name: "Nouveau consentement" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Nouveau consentement" })
      .getByLabel("Texte")
      .locator("option"),
  ).toHaveCount(2);
  await page
    .getByRole("dialog", { name: "Nouveau consentement" })
    .getByRole("button", { name: "Annuler" })
    .click();

  // Révocation : motif obligatoire.
  await page.getByLabel("Motif de la révocation").fill("Demande écrite du client (e2e)");
  await page.getByRole("button", { name: /^Révoquer/ }).click();
  await expect(page.getByRole("status")).toHaveText("Révocation enregistrée.");
  await expect(liste).toContainText("Révoqué");
  await expect(liste).toContainText("Motif de la révocation : Demande écrite du client (e2e)");
  await expect(enTete).toContainText("Révoqué · v1");

  // Trace dans l'historique.
  await page.goto(`${url}?onglet=historique`);
  await expect(page.getByRole("list", { name: "Activités" })).toContainText("Consentement révoqué");
  await expect(page.getByRole("list", { name: "Activités" })).toContainText("Consentement signé");
});

test("le PDF d'un consentement est refusé (403, journalisé) à l'administrateur, qui n'a pas consentement.gerer", async ({
  page,
}) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  const uuid = "00000000-0000-7000-8000-000000000000";
  const reponse = await page.request.get(`/api/clients/${uuid}/consentements/${uuid}/pdf`);
  expect(reponse.status()).toBe(403);
  expect(await reponse.json()).toMatchObject({ erreur: "acces_refuse" });
});

test("sans session, le PDF répond 401", async ({ page }) => {
  const uuid = "00000000-0000-7000-8000-000000000000";
  const reponse = await page.request.get(`/api/clients/${uuid}/consentements/${uuid}/pdf`);
  expect(reponse.status()).toBe(401);
});
