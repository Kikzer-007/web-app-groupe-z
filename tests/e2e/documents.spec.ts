import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 1, étape 7 : documents. Recette « un document « salaire » n'est visible
 * que par un utilisateur qui a la permission dédiée » : la fiduciaire dépose un
 * document salaire ; un courtier et la direction ne le voient ni dans la liste
 * ni par GET /api/documents/[id] (404, refus journalisé) ; l'administrateur,
 * sans `document.lire`, reçoit 403.
 */

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "latin1",
);

async function ouvrirPremiereFiche(page: Page): Promise<string> {
  await page.goto("/clients?tri=numero");
  const premiere = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .first();
  await premiere.getByRole("link").click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}/);
  return page.url().split("?")[0] ?? page.url();
}

test("la fiduciaire dépose un document salaire ; courtier, direction et administrateur n'y accèdent pas", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  const urlFiche = await ouvrirPremiereFiche(page);
  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("Aucun document visible.")).toBeVisible();

  // Un contenu qui ne correspond pas à son extension est refusé.
  // Le dépôt se fait dans la fenêtre « Déposer un document ».
  const formulaire = page.getByRole("dialog", { name: "Déposer un document" });
  await page.getByRole("button", { name: "Déposer un document" }).click();
  await formulaire.getByLabel("Fichier").setInputFiles({
    name: "piege.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("MZ\u0090\u0000programme", "latin1"),
  });
  await formulaire.getByRole("button", { name: "Déposer le document" }).click();
  // Refus du serveur : le message s'affiche dans la fenêtre, restée ouverte.
  await expect(formulaire.getByRole("alert")).toContainText("Type de fichier refusé");
  await formulaire.getByRole("button", { name: "Annuler" }).click();

  // Dépôt d'un PDF salaire, visible de la fiduciaire seulement.
  await page.getByRole("button", { name: "Déposer un document" }).click();
  await formulaire.getByLabel("Fichier").setInputFiles({
    name: "Décompte AVS 2026.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await formulaire.getByLabel("Catégorie").selectOption("salaire");
  await formulaire.getByLabel("Visibilité").selectOption("fiduciaire");
  await formulaire.getByRole("button", { name: "Déposer le document" }).click();
  await expect(page.getByRole("status")).toHaveText("Document déposé.");
  const liste = page.getByRole("list", { name: "Documents" });
  await expect(liste).toContainText("Décompte AVS 2026.pdf");
  await expect(liste).toContainText("Salaire");
  await expect(liste).toContainText("Fiduciaire");
  await expect(liste).toContainText("par Fabien Fiduciaire");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Téléchargement (même session), type figé, nom d'origine, jamais en cache.
  const href =
    (await liste
      .getByRole("link", { name: "Télécharger Décompte AVS 2026.pdf" })
      .getAttribute("href")) ?? "";
  expect(href).toMatch(/^\/api\/documents\/[0-9a-f-]{36}$/);
  const telechargement = await page.request.get(href);
  expect(telechargement.status()).toBe(200);
  expect(telechargement.headers()["content-type"]).toBe("application/pdf");
  expect(telechargement.headers()["content-disposition"]).toBe(
    `attachment; filename="D_compte AVS 2026.pdf"; filename*=UTF-8''D%C3%A9compte%20AVS%202026.pdf`,
  );
  expect(telechargement.headers()["cache-control"]).toBe("private, no-store");
  expect((await telechargement.body()).equals(PDF)).toBe(true);

  // Aperçu dans un cadre de même origine (CSP frame-src 'self').
  await liste.getByRole("link", { name: "Aperçu de Décompte AVS 2026.pdf" }).click();
  const cadre = page.frameLocator('iframe[title="Aperçu de Décompte AVS 2026.pdf"]');
  await expect(page.locator('iframe[title="Aperçu de Décompte AVS 2026.pdf"]')).toBeVisible();
  expect(cadre).toBeTruthy();
  const enLigne = await page.request.get(`${href}?disposition=inline`);
  expect(enLigne.headers()["content-disposition"]).toMatch(/^inline; /);
  await page.getByRole("link", { name: "Fermer l'aperçu" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);

  // Courtier et direction : ni dans la liste, ni par l'API (404, sans révéler l'existence).
  for (const [email, prenom] of [
    ["courtier@groupe-z.test", "Claire"],
    ["direction@groupe-z.test", "Dominique"],
  ] as const) {
    const contexte = await browser.newContext();
    const autre = await contexte.newPage();
    await seConnecter(autre, email);
    await attendreAccueil(autre, prenom);
    await autre.goto(`${urlFiche}?onglet=documents`);
    await expect(autre.getByText("Aucun document visible.")).toBeVisible();
    await expect(autre.getByText("Décompte AVS 2026.pdf")).toHaveCount(0);
    const refus = await autre.request.get(href);
    expect(refus.status()).toBe(404);
    expect(await refus.json()).toEqual({ erreur: "ressource_inconnue" });
    await contexte.close();
  }

  // Administrateur : pas de document.lire → 403 journalisé.
  const contexteAdmin = await browser.newContext();
  const admin = await contexteAdmin.newPage();
  await seConnecter(admin, "admin@groupe-z.test");
  await attendreAccueil(admin, "Alex");
  const refusAdmin = await admin.request.get(href);
  expect(refusAdmin.status()).toBe(403);
  await contexteAdmin.close();

  // Sans session : 401.
  const anonyme = await browser.newContext();
  expect((await anonyme.request.get(href)).status()).toBe(401);
  await anonyme.close();
});

test("un document groupe est visible par toutes les entités et le back-office peut le supprimer", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  const urlFiche = await ouvrirPremiereFiche(page);
  await page.goto(`${urlFiche}?onglet=documents`);
  await page.getByRole("button", { name: "Déposer un document" }).click();
  const formulaire = page.getByRole("dialog", { name: "Déposer un document" });
  await formulaire.getByLabel("Fichier").setInputFiles({
    name: "Courrier du 01.12.2026.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await formulaire.getByLabel("Catégorie").selectOption("correspondance");
  await formulaire.getByRole("button", { name: "Déposer le document" }).click();
  await expect(page.getByRole("status")).toHaveText("Document déposé.");
  // Le courtier n'a pas document.supprimer.
  await expect(page.getByRole("button", { name: /Supprimer/ })).toHaveCount(0);

  const contexte = await browser.newContext();
  const backOffice = await contexte.newPage();
  await seConnecter(backOffice, "backoffice@groupe-z.test");
  await attendreAccueil(backOffice, "Bastien");
  await backOffice.goto(`${urlFiche}?onglet=documents`);
  const liste = backOffice.getByRole("list", { name: "Documents" });
  await expect(liste).toContainText("Courrier du 01.12.2026.pdf");
  await expect(liste).toContainText("par Claire Courtier");
  await backOffice.getByRole("button", { name: "Supprimer Courrier du 01.12.2026.pdf" }).click();
  // La suppression se confirme.
  await backOffice
    .getByRole("alertdialog", { name: "Supprimer ce document ?" })
    .getByRole("button", { name: "Supprimer le document" })
    .click();
  await expect(backOffice.getByRole("status")).toHaveText("Document supprimé.");
  await expect(backOffice.getByText("Courrier du 01.12.2026.pdf")).toHaveCount(0);
  await contexte.close();

  await page.reload();
  await expect(page.getByText("Courrier du 01.12.2026.pdf")).toHaveCount(0);
});
