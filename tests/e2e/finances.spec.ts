import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 3, étape 3.0 : budgets des mandats (onglet Finances, liste, export). */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("la direction tient le budget d'un mandat et le retrouve dans la liste", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");

  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Finances internes" })
    .click();
  // La direction arrive sur la rentabilité (étape 3.3), puis passe aux budgets.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rentabilité des mandats");
  await accessible(page);
  await expect(page.getByRole("table")).toContainText("M-000001");
  const rentabilite = await page.request.get(
    `/api/finances/rentabilite/export?annee=${new Date().getFullYear()}`,
  );
  expect(rentabilite.status()).toBe(200);
  expect(await rentabilite.text()).toContain("Coût interne");
  await page
    .getByRole("navigation", { name: "Finances internes" })
    .getByRole("link", { name: "Budgets" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Budgets des mandats");
  await accessible(page);
  const export_ = await page.request.get(
    `/api/finances/budgets/export?annee=${new Date().getFullYear()}`,
  );
  expect(export_.status()).toBe(200);
  expect(await export_.text()).toContain("Honoraires prévus");

  // Le premier mandat budgété, onglet Finances.
  await page.getByRole("table").getByRole("link").first().click();
  await expect(page.getByRole("link", { name: "Finances", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText(/^Budget \d{4}$/)).toBeVisible();
  await expect(page.getByText(/^Rentabilité \d{4}$/)).toBeVisible();
  await accessible(page);

  // Une ligne pour tout le mandat, puis sa modification et sa suppression.
  await page.getByRole("button", { name: "Ajouter une ligne" }).click();
  const ajout = page.getByRole("dialog", { name: /^Ajouter une ligne au budget/ });
  await ajout.getByLabel("Prestation").selectOption({ label: "Tout le mandat" });
  await ajout.getByLabel("Honoraires prévus (CHF)").fill("1'250");
  await accessible(page);
  await ajout.getByRole("button", { name: "Ajouter la ligne" }).click();
  await expect(messages(page)).toHaveText(/^Ligne « Tout le mandat » ajoutée au budget \d{4}\.$/);
  const lignes = page.getByRole("table", { name: /^Lignes du budget/ });
  const ligne = lignes.getByRole("row", { name: /Tout le mandat/ });
  await expect(ligne).toContainText("1'250");
  await ligne.getByRole("button", { name: "Modifier la ligne : Tout le mandat" }).click();
  const edition = page.getByRole("dialog", { name: /: Tout le mandat$/ });
  await expect(edition.getByLabel("Honoraires prévus (CHF)")).toHaveValue("1250");
  await edition.getByLabel("Heures").fill("1,1");
  await edition.getByRole("button", { name: "Enregistrer la ligne" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Heures au quart d'heure, par exemple 40, 12,5 ou 12:30.",
  );
  await lignes
    .getByRole("row", { name: /Tout le mandat/ })
    .getByRole("button", { name: "Modifier la ligne : Tout le mandat" })
    .click();
  await page
    .getByRole("dialog", { name: /: Tout le mandat$/ })
    .getByLabel("Heures")
    .fill("10");
  await page
    .getByRole("dialog", { name: /: Tout le mandat$/ })
    .getByRole("button", { name: "Enregistrer la ligne" })
    .click();
  await expect(messages(page)).toHaveText(/^Ligne « Tout le mandat » du budget \d{4} modifiée\.$/);
  await lignes
    .getByRole("row", { name: /Tout le mandat/ })
    .getByRole("button", { name: "Supprimer la ligne : Tout le mandat" })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer la ligne" }).click();
  await expect(messages(page)).toHaveText(/^Ligne « Tout le mandat » supprimée du budget \d{4}\.$/);
});

test("un courtier n'a ni le menu ni la liste des budgets", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(
    page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("link", { name: "Finances internes" }),
  ).toHaveCount(0);
  await page.goto("/finances/budgets");
  await expect(page).toHaveURL(/acces-refuse/);
});

test("le back-office saisit un honoraire ; la direction l'annule et l'exporte", async ({
  page,
}) => {
  await seConnecter(page, "backoffice@groupe-z.test");
  await attendreAccueil(page, "Bastien");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Finances internes" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Honoraires facturés");
  await accessible(page);
  // Le back-office n'a ni les budgets ni l'export.
  expect((await page.request.get("/finances/budgets")).url()).toMatch(/acces-refuse/);
  expect((await page.request.get("/api/finances/honoraires/export")).status()).toBe(403);

  const aujourdhui = new Date().toISOString().slice(0, 10);
  const numero = `FZ-E2E-${Date.now()}`;
  await page.getByText("Saisir un honoraire").click();
  const formulaire = page.getByRole("form", { name: "Nouvel honoraire" });
  await formulaire.getByLabel("N° de mandat").fill("M-999999");
  await formulaire.getByLabel("Date de facture").fill(aujourdhui);
  await formulaire.getByLabel("Montant HT (CHF)").fill("1'234.50");
  await formulaire.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Aucun mandat visible ne porte ce numéro.",
  );
  await page.getByText("Saisir un honoraire").click();
  await formulaire.getByLabel("N° de mandat").fill("M-000001");
  await formulaire.getByLabel("Date de facture").fill(aujourdhui);
  await formulaire.getByLabel("Montant HT (CHF)").fill("1'234.50");
  await formulaire.getByLabel("N° de facture").fill(numero);
  await formulaire.getByRole("button", { name: "Enregistrer" }).click();
  await expect(messages(page)).toHaveText("Honoraire enregistré.");
  const ligne = page.getByRole("row", { name: new RegExp(numero) });
  await expect(ligne).toContainText("CHF 1'234.50");
  await expect(ligne).toContainText("Facturé");
  await page.context().clearCookies();

  // La direction retrouve la facture dans l'onglet Finances du mandat et l'annule.
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/finances/honoraires");
  await page
    .getByRole("row", { name: new RegExp(numero) })
    .getByRole("link")
    .click();
  await expect(page.getByText(/^Honoraires facturés \d{4}$/)).toBeVisible();
  await accessible(page);
  await page
    .getByRole("row", { name: new RegExp(numero) })
    .getByRole("button", { name: "Annuler la facture…" })
    .click();
  await page
    .getByRole("alertdialog", { name: new RegExp(`Annuler la facture du .*${numero}`) })
    .getByRole("button", { name: "Annuler la facture" })
    .click();
  await expect(messages(page)).toHaveText(
    "Honoraire annulé : il reste visible et sort des totaux.",
  );
  const exporte = await page.request.get(
    `/api/finances/honoraires/export?annee=${aujourdhui.slice(0, 4)}&statut=annule`,
  );
  expect(exporte.status()).toBe(200);
  expect(await exporte.text()).toContain(numero);
});

test("le cron note les dépassements ; la direction règle les seuils", async ({ page, request }) => {
  // Cron : refusé sans secret ; avec, il note les seuils franchis des budgets fictifs.
  expect((await request.get("/api/cron/depassements")).status()).toBe(401);
  const cron = await request.get("/api/cron/depassements", {
    headers: { Authorization: `Bearer ${process.env["CRON_SECRET"] ?? ""}` },
  });
  expect(cron.status()).toBe(200);
  const bilan = (await cron.json()) as { alertes: number; erreurs: string[] };
  expect(bilan.erreurs).toEqual([]);
  // Relancé : rien de nouveau.
  const encore = await request.get("/api/cron/depassements", {
    headers: { Authorization: `Bearer ${process.env["CRON_SECRET"] ?? ""}` },
  });
  expect(await encore.json()).toMatchObject({ alertes: 0, taches: 0 });

  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/mandats?vue=tous");
  await expect(page.getByText(/^Budget (dépassé|à surveiller)$/).first()).toBeVisible();

  await page.goto("/finances/rentabilite");
  const seuils = page.getByRole("form", { name: "Seuils de dépassement" });
  await seuils.getByLabel("Avertissement (%)").fill("100");
  await seuils.getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "L'avertissement doit rester sous le dépassement.",
  );
  await seuils.getByLabel("Avertissement (%)").fill("75");
  await seuils.getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(messages(page)).toHaveText("Seuils enregistrés.");
  await expect(page.getByText("À 75 % du budget ou plus")).toBeVisible();
  await accessible(page);
  // Remis comme avant.
  await seuils.getByLabel("Avertissement (%)").fill("80");
  await seuils.getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(messages(page)).toHaveText("Seuils enregistrés.");
});

test("le responsable voit ses mandats en dépassement et leur rentabilité, sans coût ni marge", async ({
  page,
}) => {
  // Après le passage du cron (test précédent), le back-office est responsable de mandats fictifs budgétés.
  await seConnecter(page, "backoffice@groupe-z.test");
  await attendreAccueil(page, "Bastien");
  const carte = page.getByText("Mes mandats en dépassement");
  await expect(carte).toBeVisible();
  await accessible(page);
  await page
    .getByRole("link", { name: /^M-\d+ · / })
    .first()
    .click();
  await expect(page.getByText(/^Rentabilité \d{4}$/)).toBeVisible();
  await expect(page.getByText(/^(Dépassé|\d+ % atteints)$/).first()).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByText("Valeur du temps", { exact: true })).toBeVisible();
  await expect(main.getByText("Coût interne", { exact: true })).toHaveCount(0);
  await expect(main.getByText("Marge", { exact: true })).toHaveCount(0);
  await accessible(page);
});
