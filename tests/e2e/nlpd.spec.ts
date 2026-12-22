import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { lireZip } from "../../src/lib/nlpd/zip";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 1, étape 8 : recette « l'export nLPD d'un client contient toutes ses
 * données et rien d'autre », puis effacement avec aperçu, rapport et fiche
 * anonymisée. Réservé à l'administrateur (Q18).
 */

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "latin1");

async function ouvrirPremiereFiche(
  page: Page,
): Promise<{ url: string; id: string; numero: string }> {
  await page.goto("/clients?tri=numero");
  await page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .first()
    .getByRole("link")
    .click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}/);
  const url = page.url().split("?")[0] ?? "";
  const id = url.split("/").pop() ?? "";
  const numero =
    (
      await page
        .getByRole("navigation", { name: "Fil d'Ariane" })
        .locator("[aria-current='page']")
        .textContent()
    )?.trim() ?? "";
  return { url, id, numero };
}

test("l'administrateur exporte un client (tout, rien d'autre) puis l'efface avec aperçu et rapport", async ({
  page,
  browser,
}) => {
  // Un courtier enrichit la fiche : activité et document (données d'entité, invisibles à l'administrateur hors nLPD).
  const contexteCourtier = await browser.newContext();
  const courtier = await contexteCourtier.newPage();
  await seConnecter(courtier, "courtier@groupe-z.test");
  await attendreAccueil(courtier, "Claire");
  const fiche = await ouvrirPremiereFiche(courtier);
  expect(fiche.numero).toMatch(/^Z-\d{6}$/);
  await courtier.goto(`${fiche.url}?onglet=historique`);
  await courtier.getByRole("button", { name: "Noter une activité" }).click();
  const activite = courtier.getByRole("dialog", { name: "Nouvelle activité" });
  await activite.getByLabel("Titre de l'activité").fill("Appel avant export (e2e)");
  await activite.getByRole("button", { name: "Ajouter l'activité" }).click();
  await expect(courtier.getByRole("status")).toHaveText("Activité ajoutée.");
  await courtier.goto(`${fiche.url}?onglet=documents`);
  await courtier.getByRole("button", { name: "Déposer un document" }).click();
  const formulaire = courtier.getByRole("dialog", { name: "Déposer un document" });
  await formulaire
    .getByLabel("Fichier")
    .setInputFiles({ name: "Lettre e2e.pdf", mimeType: "application/pdf", buffer: PDF });
  await formulaire.getByLabel("Catégorie").selectOption("correspondance");
  await formulaire.getByRole("button", { name: "Déposer le document" }).click();
  await expect(courtier.getByRole("status")).toHaveText("Document déposé.");
  // Le courtier n'a pas nlpd.exporter.
  expect(
    (
      await courtier.request.get(
        `/api/nlpd/${fiche.id}/export?motif=Tentative%20non%20autoris%C3%A9e`,
      )
    ).status(),
  ).toBe(403);

  // Administrateur : dossier nLPD par numéro groupe.
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await page.getByRole("link", { name: "Administration" }).click();
  await page.getByRole("link", { name: /^nLPD/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("nLPD : export et effacement");
  await page.getByLabel("N° groupe").fill("Z-999999");
  await page.getByRole("button", { name: "Ouvrir le dossier" }).click();
  await expect(page.locator("p[role='alert']")).toHaveText("Aucun client Z-999999.");
  await page.getByLabel("N° groupe").fill(fiche.numero.replace(/^Z-0*/, ""));
  await page.getByRole("button", { name: "Ouvrir le dossier" }).click();
  await expect(page).toHaveURL(new RegExp(`/administration/nlpd/${fiche.id}$`));
  const contenu = page.getByRole("definition").filter({ hasText: /^\d+$/ });
  expect(await contenu.count()).toBeGreaterThan(0);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Export : motif obligatoire, archive complète.
  expect((await page.request.get(`/api/nlpd/${fiche.id}/export`)).status()).toBe(400);
  const reponse = await page.request.get(
    `/api/nlpd/${fiche.id}/export?motif=${encodeURIComponent("Demande d'accès du client reçue le 01.12.2026")}`,
  );
  expect(reponse.status()).toBe(200);
  expect(reponse.headers()["content-type"]).toBe("application/zip");
  expect(reponse.headers()["content-disposition"]).toMatch(
    new RegExp(`^attachment; filename="export-nlpd-${fiche.numero}-`),
  );
  const entrees = lireZip(new Uint8Array(await reponse.body()));
  const noms = entrees.map((e) => e.nom);
  expect(noms.slice(0, 2)).toEqual(["client.json", "client.pdf"]);
  expect(noms.some((n) => /^documents\/[0-9a-f]{8}-Lettre e2e\.pdf$/.test(n))).toBe(true);
  expect(Buffer.from(entrees[1]!.contenu.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  const json = JSON.parse(new TextDecoder().decode(entrees[0]!.contenu)) as {
    motif: string;
    client: {
      id: string;
      numeroGroupe: string;
      activites: { titre: string; clientId: string }[];
      documents: { nom: string; clientId: string }[];
      journal: { clientId: string }[];
      identifiantsExternes: { clientId: string }[];
      entites: { clientId: string }[];
      consentements: { clientId: string }[];
      taches: { clientId: string }[];
    };
  };
  expect(json.motif).toBe("Demande d'accès du client reçue le 01.12.2026");
  expect(json.client.id).toBe(fiche.id);
  expect(json.client.numeroGroupe).toBe(fiche.numero);
  expect(json.client.activites.map((a) => a.titre)).toContain("Appel avant export (e2e)");
  expect(json.client.documents.map((d) => d.nom)).toContain("Lettre e2e.pdf");
  // Rien d'autre : chaque ligne exportée appartient à ce client.
  for (const table of [
    "activites",
    "documents",
    "journal",
    "identifiantsExternes",
    "entites",
    "consentements",
    "taches",
  ] as const) {
    expect(json.client[table].every((l) => l.clientId === fiche.id)).toBe(true);
  }
  expect(json.client.journal.length).toBeGreaterThan(0);

  // Effacement : aperçu, motif, confirmation.
  const apercu = page.getByRole("table", { name: "Aperçu de l'effacement" });
  await expect(apercu).toContainText("Anonymisée");
  await expect(apercu).toContainText("Lettre e2e.pdf");
  await expect(apercu).toContainText("Pseudonymisé");
  await page
    .getByLabel("Motif de l'effacement")
    .fill("Demande écrite du client reçue le 05.12.2026");
  await page.getByLabel(`Je confirme l'effacement définitif de ${fiche.numero}`).check();
  await page.getByRole("button", { name: "Effacer définitivement" }).click();
  await expect(page.getByRole("status")).toContainText("Effacement exécuté");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    `Client effacé ${fiche.numero}`,
  );
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Effacé");
  const rapports = page.getByRole("list", { name: "Rapports d'effacement" });
  await expect(rapports).toContainText("Demande écrite du client reçue le 05.12.2026");
  await expect(rapports).toContainText("Journal pseudonymisé");
  await expect(page.getByRole("button", { name: "Effacer définitivement" })).toHaveCount(0);
  // L'historique des effacements le liste.
  await page.goto("/administration/nlpd");
  await expect(page.getByRole("table", { name: "Effacements nLPD" })).toContainText(fiche.numero);

  // Côté métier : fiche anonymisée, documents et activités disparus, client hors de la liste par défaut.
  await courtier.goto(fiche.url);
  await expect(courtier.getByRole("heading", { level: 1 })).toHaveText(
    `Client effacé ${fiche.numero}`,
  );
  await expect(courtier.getByText("Fiche effacée au sens nLPD")).toBeVisible();
  await courtier.goto("/clients?tri=numero");
  await expect(courtier.getByRole("table")).not.toContainText(fiche.numero);
  await contexteCourtier.close();
});

test("l'administrateur ajuste une durée de conservation ; la direction n'ouvre pas la nLPD", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await page.goto("/administration");
  await page.getByRole("link", { name: /Durées de conservation/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Durées de conservation");
  const champ = page.getByLabel("Durée en mois : Correspondance");
  await expect(champ).toHaveValue("12");
  await champ.fill("24");
  await page.getByRole("button", { name: "Enregistrer Correspondance" }).click();
  await expect(page.getByRole("status")).toHaveText("Durée enregistrée.");
  await expect(page.getByLabel("Durée en mois : Correspondance")).toHaveValue("24");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  const contexte = await browser.newContext();
  const direction = await contexte.newPage();
  await seConnecter(direction, "direction@groupe-z.test");
  await attendreAccueil(direction, "Dominique");
  await direction.goto("/administration/nlpd");
  await expect(direction).toHaveURL(/\/acces-refuse/);
  await contexte.close();
});
