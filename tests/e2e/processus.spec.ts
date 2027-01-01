import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 2, étape 2.3 : modèles de processus et lancement depuis la fiche du mandat. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("la direction complète un modèle fictif puis le lance sur un mandat", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");

  // Modèles : les exemples fictifs du seed.
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Modèles de processus" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Modèles de processus");
  await expect(
    page.getByRole("link", { name: "Décompte TVA trimestriel (exemple)" }),
  ).toBeVisible();
  await accessible(page);

  // Une étape de plus, après la transmission.
  await page.getByRole("link", { name: "Décompte TVA trimestriel (exemple)" }).click();
  await expect(
    page.getByRole("list", { name: "Étapes du modèle" }).getByRole("listitem"),
  ).toHaveCount(3);
  const nouvelle = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Ajouter l'étape" }) });
  await nouvelle.getByLabel("Titre").fill("Classer le décompte (e2e)");
  await nouvelle.getByLabel("Délai (jours ouvrables)").fill("1");
  await nouvelle.getByLabel("3. Valider et transmettre le décompte").check();
  await nouvelle.getByRole("button", { name: "Ajouter l'étape" }).click();
  await expect(page.getByRole("status")).toHaveText("Étape ajoutée.");
  await expect(page.getByRole("list", { name: "Étapes du modèle" })).toContainText(
    "Après : 3. Valider et transmettre le décompte",
  );
  await accessible(page);

  // Lancement depuis un mandat actif : modèle, période, aperçu, confirmation.
  await page.goto("/mandats?vue=tous&q=Geisendorf");
  await page.getByRole("link", { name: "Geisendorf et Funk SA" }).first().click();
  await page.waitForURL(/\/mandats\/[0-9a-f-]{36}/);
  await page
    .getByRole("navigation", { name: "Sections du mandat" })
    .getByRole("link", { name: "Suivi" })
    .click();
  await expect(page.getByText("Aucun processus lancé sur ce mandat.")).toBeVisible();
  await page.getByRole("button", { name: "Lancer un processus" }).click();
  const lancement = page.getByRole("dialog", { name: "Lancer un processus" });
  await lancement
    .getByLabel("Modèle")
    .selectOption({ label: "Décompte TVA trimestriel (exemple) (trimestriel)" });
  await lancement.getByRole("button", { name: "Choisir la période" }).click();
  // La fenêtre se rouvre après le choix du modèle ; période par défaut : le trimestre en cours.
  await expect(lancement.getByLabel("Période")).toHaveValue(/^\d{4}-T[1-4]$/);
  await lancement.getByRole("button", { name: "Voir les tâches prévues" }).click();
  const prevues = lancement.getByRole("table", { name: "Tâches prévues" });
  await expect(prevues.getByRole("row")).toHaveCount(5);
  await expect(prevues).toContainText("Classer le décompte (e2e)");
  await accessible(page);
  await lancement.getByRole("button", { name: "Lancer le processus" }).click();

  await expect(page.getByRole("status")).toHaveText("Processus lancé : ses tâches sont créées.");
  const lances = page.getByRole("table", { name: "Processus du mandat" });
  await expect(lances).toContainText(/\d(?:er|e)? trimestre \d{4}/);
  await expect(lances).toContainText("0 / 4");
  await expect(page.getByRole("table", { name: "Tâches du mandat" })).toContainText(
    "Établir le décompte TVA",
  );

  // Les tâches du processus, depuis le lien.
  await lances.getByRole("link", { name: "Décompte TVA trimestriel (exemple)" }).click();
  await expect(page).toHaveURL(/processus=/);
  await expect(page.getByRole("main")).toContainText("Contrôler les écritures soumises à la TVA");
  await expect(page.getByRole("main")).toContainText("Classer le décompte (e2e)");

  // Étape 2.4 : l'avancement, par le menu, sur ce modèle.
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Avancement" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Avancement des processus");
  await page.getByLabel("Modèle").selectOption({ label: "Décompte TVA trimestriel (exemple)" });
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(/modele=/);
  const grille = page.getByRole("table", {
    name: "Avancement : Décompte TVA trimestriel (exemple)",
  });
  const ligne = grille.getByRole("row", { name: /Geisendorf et Funk SA/ });
  await expect(ligne).toContainText("0 / 4");
  await expect(
    ligne.getByRole("link", { name: /^Contrôler les écritures soumises à la TVA : À faire/ }),
  ).toBeVisible();
  await expect(
    ligne.getByRole("link", { name: /^Établir le décompte TVA : En attente/ }),
  ).toBeVisible();
  await accessible(page);
  await page.getByText("Exporter", { exact: true }).click();
  const excel = page
    .getByRole("list", { name: "Formats d'export" })
    .getByRole("link", { name: /Excel/ });
  const href = await excel.getAttribute("href");
  expect(href).toMatch(/^\/api\/processus\/export\?modele=[0-9a-f-]{36}&format=xlsx$/);
  const csv = await page.request.get(href!.replace("format=xlsx", "format=csv"));
  expect(csv.status()).toBe(200);
  const texte = await csv.text();
  expect(texte).toContain("Geisendorf et Funk SA");
  expect(texte).toContain("1. Contrôler les écritures soumises à la TVA");
});
