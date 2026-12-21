import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 5, étape 5.4 : offres (de l'opportunité au refus) et paramètres commerciaux. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("le fiduciaire établit une offre depuis un prospect, l'envoie, en tire le PDF, puis la marque refusée", async ({
  page,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Offres" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Offres");
  await expect(page.getByRole("table", { name: "Mes offres" })).toContainText(
    "Boulangerie du Lac Sàrl",
  );
  await accessible(page);

  // Un prospect et son opportunité, puis « Créer l'offre ».
  const nom = `Fiduciaire E2E ${Date.now()} Sàrl`;
  await page.goto("/prospects?vue=mes");
  await page.getByText("Nouveau prospect", { exact: true }).click();
  const saisie = page.getByRole("form", { name: "Nouveau prospect" });
  await saisie.getByLabel("Raison sociale (société)").fill(nom);
  await saisie.getByLabel("Origine").selectOption({ label: "Salon ou événement" });
  await saisie.getByRole("button", { name: "Créer le prospect" }).click();
  await expect(messages(page)).toHaveText("Prospect créé.");
  await page.getByText("Nouvelle opportunité", { exact: true }).click();
  const opportunite = page.getByRole("form", { name: "Nouvelle opportunité" });
  await opportunite.getByLabel("Service").selectOption({ label: "Comptabilité" });
  await opportunite.getByLabel("Titre").fill("Tenue comptable (e2e)");
  await opportunite.getByRole("button", { name: "Créer l'opportunité" }).click();
  await expect(messages(page)).toHaveText("Opportunité créée.");
  await page.getByRole("link", { name: "Créer l'offre : Tenue comptable (e2e)" }).click();
  const nouvelle = page.getByRole("form", { name: "Nouvelle offre" });
  await expect(nouvelle.getByLabel("Opportunité")).toHaveValue(/[0-9a-f-]{36}/);
  await nouvelle.getByLabel("Introduction (imprimée sur l'offre)").fill("Notre proposition.");
  await nouvelle.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(messages(page)).toHaveText("Offre créée, en brouillon.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Offre O-\d{4}-\d{4}$/);

  // Une ligne ; le total se calcule.
  const ajout = page.getByRole("form", { name: "Ajouter une ligne" });
  await ajout.getByLabel("Prestation").selectOption({ label: "Tenue de comptabilité" });
  await ajout.getByLabel("Quantité").fill("12");
  await ajout.getByLabel("Unité").selectOption("heure");
  await ajout.getByLabel("Prix unitaire (CHF)").fill("140");
  await ajout.getByRole("button", { name: "Ajouter la ligne" }).click();
  await expect(messages(page)).toHaveText("Ligne ajoutée.");
  const lignes = page.getByRole("table", { name: "Lignes de l'offre" });
  await expect(lignes).toContainText("Tenue de comptabilité");
  await expect(lignes).toContainText("CHF 1'680.00");
  await accessible(page);

  // Envoi, puis PDF.
  await page.getByRole("button", { name: "Marquer envoyée" }).click();
  await expect(messages(page)).toHaveText("Offre marquée envoyée. Pensez à la relancer.");
  await expect(page.getByRole("form", { name: "Ajouter une ligne" })).toHaveCount(0);
  const lien = await page.getByRole("link", { name: "PDF de l'offre" }).getAttribute("href");
  const pdf = await page.request.get(lien!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Refus pour le prix : l'opportunité est perdue.
  await page.getByText("Marquer refusée", { exact: true }).click();
  const refus = page.getByRole("form", { name: "Refus de l'offre" });
  await refus.getByLabel("Motif").selectOption({ label: "Prix" });
  await refus.getByLabel("Précision").fill("Préfère tenir sa comptabilité seul");
  await refus.getByRole("button", { name: "Confirmer le refus" }).click();
  await expect(messages(page)).toHaveText("Offre refusée. L'opportunité est perdue.");
  await expect(page.getByRole("main")).toContainText("Prix — Préfère tenir sa comptabilité seul");
  await accessible(page);

  // L'offre acceptée du seed propose de préparer le mandat.
  await page.goto("/offres?vue=mes&etat=acceptees");
  await page.getByRole("table", { name: "Mes offres" }).getByRole("link").first().click();
  await expect(page.getByRole("main")).toContainText("Acceptée");
});

test("la direction voit les offres à relancer et tient les motifs de perte", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/offres?vue=toutes&etat=a_relancer");
  const liste = page.getByRole("table", { name: "Toutes les offres" });
  await expect(liste).toContainText("Révision du portefeuille choses");
  await expect(liste).toContainText("À relancer");

  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Paramètres commerciaux" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Paramètres commerciaux");
  await expect(page.getByRole("form", { name: "Étapes du pipeline : Courtage" })).toBeVisible();
  const motif = `Motif E2E ${Date.now()}`;
  const ajout = page.getByRole("form", { name: "Ajouter : Motifs de perte" });
  await ajout.getByLabel("Nouvelle valeur").fill(motif);
  await ajout.getByRole("button", { name: "Ajouter" }).click();
  await expect(messages(page)).toHaveText("Motif enregistré.");
  // Désactivé aussitôt : il ne s'offre plus dans le pipeline.
  const ligne = page.getByRole("form", { name: `Motifs de perte : ${motif}` });
  await ligne.getByRole("checkbox").uncheck();
  await ligne.getByRole("button", { name: /^Enregistrer/ }).click();
  await expect(messages(page)).toHaveText("Motif enregistré.");
  await accessible(page);
});
