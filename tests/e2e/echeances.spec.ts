import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 3, étape 5 : calendrier des échéances (vue mois et liste, création,
 * modification, relances planifiées), cron des relances, collecte de pièces
 * sur la fiche, cloisonnement par entité.
 */

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "latin1",
);

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

const dansJours = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

test("la fiduciaire crée une échéance avec ses relances, la modifie, puis demande et valide une pièce", async ({
  page,
  browser,
  request,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/clients?tri=numero");
  const premiere = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .first();
  const numero = (await premiere.getByRole("cell").first().textContent())?.trim() ?? "";
  const nom = (await premiere.getByRole("link").textContent())?.trim() ?? "";
  await premiere.getByRole("link").click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}/);
  const urlFiche = page.url().split("?")[0] ?? page.url();

  // Calendrier : vue mois par défaut.
  await page.getByRole("link", { name: "Échéances" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Échéances");
  await expect(page.getByRole("table", { name: /^Calendrier / })).toBeVisible();
  await accessible(page);

  // Création : date dans 40 jours, les cinq relances sont planifiées.
  const date = dansJours(40);
  await page.getByLabel("N° groupe du client").fill(numero);
  await page.getByLabel("Type d'échéance").selectOption("tva");
  await page.getByLabel("Date de l'échéance").fill(date);
  await page.getByLabel("Libellé de l'échéance").fill("Décompte TVA (e2e)");
  await page.getByRole("button", { name: "Créer l'échéance" }).click();
  await expect(page.getByRole("status")).toHaveText("Échéance créée, 5 relances planifiées.");
  const detail = page.getByRole("heading", { name: /Décompte TVA \(e2e\)/ });
  await expect(detail).toBeVisible();
  const relances = page.getByRole("list", { name: "Relances de l'échéance" }).getByRole("listitem");
  await expect(relances).toHaveCount(5);
  await expect(relances.first()).toContainText("Client · J-30");
  await expect(relances.first()).toContainText("Prévue");
  await accessible(page);

  // Vue liste : l'échéance y figure avec l'état de ses relances.
  await page.getByLabel("Vue").selectOption("liste");
  await page.getByRole("button", { name: "Filtrer" }).click();
  const liste = page.getByRole("list", { name: "Échéances" });
  await expect(liste).toContainText("Décompte TVA (e2e)");
  await expect(liste).toContainText("0 envoyée, 5 prévues");
  await liste.getByRole("link", { name: "Décompte TVA (e2e)" }).click();

  // Modification : nouvelle date, statut en cours, relances au collaborateur désactivées.
  const formulaire = page.getByRole("form", { name: "Modifier l'échéance" });
  await formulaire.getByLabel("Date").fill(dansJours(50));
  await formulaire.getByLabel("Statut").selectOption("en_cours");
  await formulaire.getByLabel("Collaborateur").uncheck();
  await formulaire.getByRole("button", { name: "Enregistrer l'échéance" }).click();
  await expect(page.getByRole("status")).toHaveText("Échéance « en cours » enregistrée.");
  const relancesApres = page
    .getByRole("list", { name: "Relances de l'échéance" })
    .getByRole("listitem");
  await expect(relancesApres.filter({ hasText: "Annulée" })).toHaveCount(2);
  await expect(relancesApres.filter({ hasText: "Prévue" })).toHaveCount(3);

  // Navigation par mois.
  await page.getByLabel("Vue").selectOption("mois");
  await page.getByRole("button", { name: "Filtrer" }).click();
  const titreMois = (await page.getByRole("heading", { level: 2 }).first().textContent()) ?? "";
  await page.getByRole("link", { name: "Mois suivant" }).click();
  await expect(page.getByRole("heading", { level: 2 }).first()).not.toHaveText(titreMois);

  // Cron des relances : refusé sans secret, bilan avec.
  expect((await request.get("/api/cron/relances")).status()).toBe(401);
  const cron = await request.get("/api/cron/relances", {
    headers: { Authorization: `Bearer ${process.env["CRON_SECRET"] ?? ""}` },
  });
  expect(cron.status()).toBe(200);
  expect(await cron.json()).toMatchObject({
    dues: expect.any(Number),
    envoyees: expect.any(Number),
    echecs: expect.any(Number),
  });

  // Collecte de pièces sur la fiche : demande liée à l'échéance.
  await page.goto(`${urlFiche}?onglet=pieces`);
  await expect(page.getByText("Aucune pièce demandée.")).toBeVisible();
  await page.getByRole("button", { name: "Demander une pièce" }).click();
  const fenetrePiece = page.getByRole("dialog", { name: "Demander une pièce" });
  await fenetrePiece.getByLabel("Pièce demandée").fill("Relevés bancaires (e2e)");
  await fenetrePiece.getByLabel("Catégorie attendue").selectOption("comptable");
  await fenetrePiece.getByLabel("Attendue pour le").fill(dansJours(20));
  const optionEcheance = fenetrePiece
    .getByLabel("Échéance liée")
    .locator("option", { hasText: "Décompte TVA (e2e)" });
  await fenetrePiece
    .getByLabel("Échéance liée")
    .selectOption((await optionEcheance.getAttribute("value")) ?? "");
  await fenetrePiece.getByRole("button", { name: "Demander la pièce" }).click();
  await expect(page.getByRole("status")).toHaveText("Pièce demandée.");
  const enCours = page.getByRole("list", { name: "Demandes en cours" });
  await expect(enCours).toContainText("Relevés bancaires (e2e)");
  await expect(enCours).toContainText("Demandée");
  await expect(enCours).toContainText("échéance « Décompte TVA (e2e) »");
  await expect(enCours.getByRole("button", { name: "Joindre" })).toBeDisabled();
  await accessible(page);

  // Dépôt du document dans l'onglet Documents, puis rattachement à la demande.
  await page
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Documents" })
    .first()
    .click();
  await page.getByRole("button", { name: "Déposer un document" }).click();
  const depot = page.getByRole("dialog", { name: "Déposer un document" });
  await depot.getByLabel("Fichier").setInputFiles({
    name: "Relevés 2026.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await depot.getByLabel("Catégorie").selectOption("comptable");
  await depot.getByLabel("Visibilité").selectOption("fiduciaire");
  await depot.getByRole("button", { name: "Déposer le document" }).click();
  await expect(page.getByRole("status")).toHaveText("Document déposé.");
  await page.getByRole("link", { name: "Pièces" }).click();
  await enCours.getByLabel("Document déposé").selectOption({ label: "Relevés 2026.pdf" });
  await enCours.getByRole("button", { name: "Joindre" }).click();
  await expect(page.getByRole("status")).toHaveText("Document joint à la demande.");
  await expect(enCours).toContainText("Déposée");
  await enCours.getByLabel("Motif du refus").fill("Il manque décembre");
  await enCours.getByRole("button", { name: "Refuser" }).click();
  await expect(page.getByRole("status")).toHaveText("Pièce refusée, le client est à relancer.");
  await expect(enCours).toContainText("refus : Il manque décembre");
  await enCours.getByLabel("Document déposé").selectOption({ label: "Relevés 2026.pdf" });
  await enCours.getByRole("button", { name: "Joindre" }).click();
  await enCours.getByRole("button", { name: "Valider la pièce" }).click();
  await expect(page.getByRole("status")).toHaveText("Pièce validée.");
  await expect(page.getByRole("list", { name: "Pièces validées" })).toContainText(
    "Relevés bancaires (e2e)",
  );
  await expect(page.getByText("Aucune pièce demandée.")).toBeVisible();
  await accessible(page);

  // Un courtier ne voit ni l'échéance ni la demande de la fiduciaire.
  const contexte = await browser.newContext();
  const courtier = await contexte.newPage();
  await seConnecter(courtier, "courtier@groupe-z.test");
  await attendreAccueil(courtier, "Claire");
  await courtier.goto("/echeances?vue=liste");
  await expect(courtier.getByRole("heading", { level: 1 })).toHaveText("Échéances");
  await expect(courtier.locator("main")).not.toContainText("Décompte TVA (e2e)");
  await courtier.goto(`${urlFiche}?onglet=pieces`);
  await expect(courtier.getByText("Aucune pièce demandée.")).toBeVisible();
  await expect(courtier.locator("main")).not.toContainText("Relevés bancaires (e2e)");
  await expect(courtier.locator("main")).not.toContainText(nom + " : ");
  await contexte.close();
});
