import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 3, étape 4 : pipeline des opportunités. Création manuelle, déplacement
 * par le menu « Déplacer vers » (clavier) et par glisser-déposer, signature
 * avec ajout du service, recommandation interne vue par l'autre entité,
 * cloisonnement.
 */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

const colonne = (page: Page, libelle: string) =>
  page.getByRole("list", { name: `Opportunités ${libelle}` });

test("un courtier fait avancer une opportunité jusqu'à la signature et recommande un service à la fiduciaire", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/clients?tri=numero");
  const premiere = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .first();
  const numero = (await premiere.getByRole("cell").first().textContent())?.trim() ?? "";
  const nom = (await premiere.getByRole("link").textContent())?.trim() ?? "";

  await page.getByRole("link", { name: "Pipeline" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pipeline");
  await accessible(page);
  // Tout le tableau visible sans défilement : un défilement pendant le glisser l'interrompt.
  await page.setViewportSize({ width: 1400, height: 1600 });

  // Création manuelle pour ma propre entité.
  await page.getByLabel("N° groupe du client").fill(numero);
  await page.getByLabel("Service proposé").selectOption("courtage:hypotheques");
  await page.getByLabel("Titre de l'opportunité").fill("Hypothèque (e2e)");
  await page.getByLabel("Montant estimé (CHF)").fill("500000");
  await page.getByRole("button", { name: "Créer l'opportunité" }).click();
  await expect(page.getByRole("status")).toHaveText("Opportunité créée.");
  const carte = page.getByRole("article", { name: `${nom} : Hypothèque (e2e)` });
  await expect(colonne(page, "Détectée")).toContainText("Hypothèque (e2e)");
  await expect(carte).toContainText("CHF 500'000.00");
  await expect(carte).toContainText("Manuelle");
  await accessible(page);

  // Déplacement au clavier : menu « Déplacer vers » puis bouton de transition.
  await carte.getByText("Déplacer vers").click();
  await carte.getByRole("button", { name: "Proposée" }).click();
  await expect(page.getByRole("status")).toHaveText("Opportunité « proposée ».");
  await expect(colonne(page, "Proposée")).toContainText("Hypothèque (e2e)");
  await expect(colonne(page, "Détectée")).not.toContainText("Hypothèque (e2e)");

  // Glisser-déposer vers « Offre en cours » (une fois le tableau hydraté).
  await expect(page.getByTestId("pipeline")).toHaveAttribute("data-glisser", "actif");
  await carte.dragTo(page.locator('[data-statut="offre_en_cours"]'), {
    targetPosition: { x: 60, y: 60 },
  });
  await expect(page.getByRole("status")).toHaveText("Opportunité « offre en cours ».");
  await expect(colonne(page, "Offre en cours")).toContainText("Hypothèque (e2e)");

  // Signature avec ajout du service à la fiche.
  await carte.getByText("Déplacer vers").click();
  await expect(carte.getByLabel("Ajouter le service à la fiche")).toBeChecked();
  await carte.getByRole("button", { name: "Signée" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Opportunité « signée ». Service ajouté à la fiche du client.",
  );
  await expect(colonne(page, "Signée")).toContainText("Hypothèque (e2e)");
  await expect(carte.getByText("Déplacer vers")).toHaveCount(0);

  // Recommandation interne : un service de la fiduciaire.
  await page.getByLabel("N° groupe du client").fill(numero);
  await page.getByLabel("Service proposé").selectOption("fiduciaire:salaires");
  await page.getByLabel("Titre de l'opportunité").fill("Salaires (e2e)");
  await page.getByRole("button", { name: "Créer l'opportunité" }).click();
  await expect(page.getByRole("status")).toHaveText("Recommandation transmise.");
  // Pas dans mon pipeline, mais dans « Mes recommandations » avec son statut seulement.
  await expect(page.getByTestId("pipeline")).not.toContainText("Salaires (e2e)");
  const recommandations = page.getByRole("list", { name: "Mes recommandations" });
  await expect(recommandations).toContainText(nom);
  await expect(recommandations).toContainText("Fiduciaire");
  await expect(recommandations).toContainText("Détectée");
  await expect(recommandations).not.toContainText("Salaires (e2e)");
  await page.getByRole("link", { name: "Accueil" }).click();
  await expect(page.getByRole("list", { name: "Mes recommandations" })).toContainText(nom);

  // La fiduciaire reçoit la recommandation, la perd avec un motif ; le courtier voit « Perdue ».
  const contexte = await browser.newContext();
  const fiduciaire = await contexte.newPage();
  await seConnecter(fiduciaire, "fiduciaire@groupe-z.test");
  await attendreAccueil(fiduciaire, "Fabien");
  await fiduciaire.goto("/pipeline");
  const recue = fiduciaire.getByRole("article", { name: `${nom} : Salaires (e2e)` });
  await expect(colonne(fiduciaire, "Détectée")).toContainText("Salaires (e2e)");
  await expect(recue).toContainText("Recommandation");
  await expect(recue).toContainText("Collaborateur d'une autre entité");
  await expect(colonne(fiduciaire, "Détectée")).not.toContainText("Hypothèque (e2e)");
  await recue.getByText("Déplacer vers").click();
  await recue.getByLabel("Motif de la perte").selectOption({ label: "Concurrent choisi" });
  await recue.getByLabel("Précision").fill("Déjà équipé");
  await recue.getByRole("button", { name: "Perdue" }).click();
  await expect(fiduciaire.getByRole("status")).toHaveText("Opportunité « perdue ».");
  await fiduciaire.getByText(/^Perdue \(\d+\)$/).click();
  const perdues = fiduciaire.getByRole("list", { name: "Opportunités perdues" });
  await expect(perdues).toContainText("Salaires (e2e)");
  await expect(perdues).toContainText("Concurrent choisi — Déjà équipé");
  await accessible(fiduciaire);
  await contexte.close();

  await page.goto("/pipeline");
  await expect(page.getByRole("list", { name: "Mes recommandations" })).toContainText("Perdue");
});

test("un informaticien ne voit ni les opportunités du courtage ni celles de la fiduciaire", async ({
  page,
}) => {
  await seConnecter(page, "informaticien@groupe-z.test");
  await attendreAccueil(page, "Inès");
  await page.goto("/pipeline");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pipeline");
  await expect(page.getByTestId("pipeline")).not.toContainText("(e2e)");
  await expect(page.getByLabel("Entité", { exact: true })).toHaveText(
    /Toutes mes entités\s*Informatique/,
  );
});
