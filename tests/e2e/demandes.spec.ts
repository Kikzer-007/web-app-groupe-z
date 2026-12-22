import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 5, étape 5.2 : demandes clients (L5-4). */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("le fiduciaire voit ses demandes en retard, saisit, répond et crée la tâche", async ({
  page,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  // Accueil : la carte n'apparaît que s'il y a un retard.
  const carte = page.getByRole("list", { name: "Mes demandes en retard" });
  await expect(carte.getByText("Attestation de salaire pour la banque (exemple)")).toBeVisible();

  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Demandes" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demandes clients");
  const liste = page.getByRole("table", { name: "Mes demandes" });
  const ligne = liste.getByRole("row", { name: /Attestation de salaire pour la banque/ });
  await expect(ligne.getByText("En retard")).toBeVisible();
  await accessible(page);

  // Saisie en une ligne, client par son numéro (celui de la demande en retard).
  const numero = (await ligne.locator(".font-mono").textContent())!.trim();
  const objet = `Copie du bilan 2025 (e2e ${Date.now()})`;
  const saisie = page.getByRole("form", { name: "Nouvelle demande" });
  await saisie.getByLabel("N° client").fill(numero);
  await saisie.getByLabel("Catégorie").selectOption({ label: "Pièce à fournir (5 j)" });
  await saisie.getByLabel("Objet").fill(objet);
  await saisie.getByRole("button", { name: "Enregistrer" }).click();
  await expect(messages(page)).toHaveText("Demande enregistrée.");
  await page.getByRole("link", { name: objet }).click();
  await page.waitForURL(/\/demandes\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(objet);
  await accessible(page);

  // Répondre : la date de réponse se met seule.
  const suivi = page.getByRole("form", { name: "Modifier la demande" });
  await suivi.getByLabel("Statut").selectOption("repondue");
  await suivi.getByLabel("Réponse donnée").fill("Bilan envoyé par e-mail (exemple).");
  await suivi.getByRole("button", { name: "Enregistrer" }).click();
  await expect(messages(page)).toHaveText("Demande enregistrée.");
  await expect(page.getByText("Répondue", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer la tâche" })).toHaveCount(0);

  // Rouverte, puis le travail qui suit devient une tâche liée.
  await suivi.getByLabel("Statut").selectOption("en_cours");
  await suivi.getByRole("button", { name: "Enregistrer" }).click();
  await expect(messages(page)).toHaveText("Demande enregistrée.");
  await page.getByRole("button", { name: "Créer la tâche" }).click();
  await page.waitForURL(/\/taches\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(objet);
});

test("onglet Demandes de la fiche client : saisie, client connu", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/demandes?vue=toutes&etat=toutes");
  await page
    .getByRole("row", { name: /Attestation de salaire pour la banque/ })
    .getByRole("link")
    .nth(1)
    .click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}/);
  await page.getByRole("link", { name: "Activité" }).click();
  await page
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Demandes", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Demandes", exact: true })).toBeVisible();
  const objet = `Question sur les acomptes (e2e ${Date.now()})`;
  // La saisie s'ouvre dans la fenêtre « Nouvelle demande ».
  await page.getByRole("button", { name: "Nouvelle demande" }).click();
  const saisie = page.getByRole("dialog", { name: "Nouvelle demande" });
  await expect(saisie.getByLabel("N° client")).toHaveCount(0);
  await saisie.getByLabel("Catégorie").selectOption({ label: "Question (3 j)" });
  await saisie.getByLabel("Objet").fill(objet);
  await saisie.getByLabel("Canal").selectOption("telephone");
  await saisie.getByRole("button", { name: "Enregistrer la demande" }).click();
  await expect(messages(page)).toHaveText("Demande enregistrée.");
  await expect(
    page.getByRole("table", { name: "Demandes du client" }).getByRole("link", { name: objet }),
  ).toBeVisible();
  await accessible(page);
});

test("la direction tient les catégories de demandes", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Catégories de demandes" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Catégories de demandes");
  const libelle = `Résiliation (e2e ${Date.now()})`;
  const nouvelle = page.getByRole("form", { name: "Nouvelle catégorie de demande" });
  await nouvelle.getByLabel("Entité").selectOption("courtage");
  await nouvelle.getByLabel("Libellé").fill(libelle);
  await nouvelle.getByLabel("Délai (jours)").fill("2");
  await nouvelle.getByRole("button", { name: "Ajouter" }).click();
  await expect(messages(page)).toHaveText("Catégorie enregistrée.");
  await expect(
    page.getByRole("form", { name: `Modifier la catégorie ${libelle} (Courtage)` }),
  ).toBeVisible();
  await accessible(page);
});
