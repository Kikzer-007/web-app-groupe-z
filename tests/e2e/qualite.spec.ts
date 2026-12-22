import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 5, étape 5.0 : listes de contrôle et contrôle à quatre yeux. */

const accessible = async (page: Page) => {
  // Un badge qui change d'état change de couleur en fondu : mesurer après.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" && !a.pending),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(violations).toEqual([]);
};
const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("la direction tient les listes de contrôle", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Listes de contrôle" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Listes de contrôle");
  await expect(page.getByRole("heading", { name: "Bouclement annuel (exemple)" })).toBeVisible();
  const ajout = page.getByRole("form", { name: "Ajouter un point à Décompte TVA (exemple)" });
  await ajout.getByLabel("Nouveau point").fill("Le décompte est signé (exemple)");
  await ajout.getByRole("button", { name: "Ajouter le point" }).click();
  await expect(messages(page)).toHaveText("Point enregistré.");
  await expect(page.getByText("Le décompte est signé (exemple)")).toBeVisible();
  await accessible(page);
});

test("contrôle à quatre yeux : l'auteur attend, la direction valide, l'auteur termine", async ({
  page,
}) => {
  // Parcours long : trois connexions et quatre contrôles d'accessibilité.
  test.setTimeout(60_000);
  // L'auteur : la tâche ne se termine pas, il ne peut pas se contrôler.
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  // Vue Tableau, puis liste : « Voir le contrôle » à la place de « Terminer ».
  const titre = "Comptes annuels à établir (exemple)";
  await page.goto("/taches?vue=tableau");
  const carte = page.getByRole("article", { name: titre }).first();
  await carte.getByText("Déplacer vers").click();
  await expect(carte.getByRole("link", { name: /^Voir le contrôle/ })).toBeVisible();
  await expect(carte.getByRole("button", { name: /^Terminer/ })).toHaveCount(0);
  await page.goto("/taches?vue=liste");
  const ligne = page.getByRole("listitem").filter({ hasText: titre }).first();
  await expect(ligne.getByRole("button", { name: /^Terminer/ })).toHaveCount(0);
  await accessible(page);
  await ligne.getByRole("link", { name: /^Voir le contrôle/ }).click();
  await page.waitForURL(/\/taches\/[0-9a-f-]{36}/);
  const fiche = page.url();
  // « Terminer » cède la place au bandeau « Prochaine étape » tant que le contrôle n'est pas validé.
  await expect(page.getByRole("button", { name: "Terminer" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Prochaine étape" })).toContainText(
    "attendre le contrôle",
  );
  await expect(page.getByText("Contrôle demandé", { exact: true })).toBeVisible();
  await expect(page.getByRole("form", { name: "Contrôler la tâche" })).toHaveCount(0);
  await accessible(page);

  // La direction contrôle : chaque point répondu, puis « Valider ».
  await page.context().clearCookies();
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto(fiche);
  const formulaire = page.getByRole("form", { name: "Contrôler la tâche" });
  const points = formulaire.getByRole("group").filter({ has: page.getByRole("radio") });
  for (const point of await points.all()) {
    if ((await point.getByRole("radio").count()) === 3) {
      await point.getByRole("radio", { name: "Conforme", exact: true }).check();
    }
  }
  await accessible(page);
  await formulaire.getByRole("button", { name: "Valider" }).click();
  await expect(messages(page)).toHaveText("Contrôle enregistré.");
  await expect(page.getByText("Contrôle validé", { exact: true })).toBeVisible();

  // L'auteur termine.
  await page.context().clearCookies();
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto(fiche);
  await page.getByRole("button", { name: "Terminer" }).click();
  await expect(messages(page)).toHaveText(/^« .+ » terminée\.$/);

  // Rouverte (étape 5.6) : l'ancien contrôle ne vaut plus, il faut le redemander.
  await page.getByRole("button", { name: "Réouvrir" }).click();
  await expect(
    page.getByText(/Le travail a repris depuis le dernier contrôle validé/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Terminer" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Contrôleurs possibles" })).toBeVisible();
  await accessible(page);
  await page
    .getByRole("complementary", { name: "Prochaine étape" })
    .getByRole("button", { name: "Demander le contrôle" })
    .click();
  await expect(page.getByText("Contrôle demandé", { exact: true })).toBeVisible();
});

test("à corriger : la cause apparaît pour un point non conforme, la tâche de correction suit", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/qualite");
  // La tâche « à revoir » d'exemple : la direction la contrôle depuis sa fiche.
  await page.getByRole("link", { name: "Décompte TVA à revoir (exemple)" }).first().click();
  await page.waitForURL(/\/taches\/[0-9a-f-]{36}/);
  const formulaire = page.getByRole("form", { name: "Contrôler la tâche" });
  // Un groupe par point, nommé « 1. … », « 2. … ».
  const points = formulaire.getByRole("group", { name: /^\d+\. / });
  const premier = points.first();
  await expect(premier.getByLabel("Cause")).toBeHidden();
  await premier.getByRole("radio", { name: "Non conforme" }).check();
  await expect(premier.getByLabel("Cause")).toBeVisible();
  await premier.getByLabel("Cause").selectOption({ label: "Erreur de calcul" });
  await premier
    .getByLabel("Ce qui ne va pas")
    .fill("Chiffre d'affaires du 1er trimestre (exemple)");
  for (const point of (await points.all()).slice(1)) {
    await point.getByRole("radio", { name: "Conforme", exact: true }).check();
  }
  await accessible(page);
  await formulaire.getByRole("button", { name: "À corriger" }).click();
  await expect(messages(page)).toHaveText("Contrôle enregistré.");
  const historique = page.getByRole("list", { name: "Anomalies" }).first();
  await expect(historique).toContainText("Erreur de calcul");
  await expect(historique).toContainText("Majeure");

  // La tâche de correction du responsable, avec ses anomalies.
  await page
    .getByRole("link", { name: "Corriger : Décompte TVA à revoir (exemple)" })
    .first()
    .click();
  await page.waitForURL(/\/taches\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "Correction" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Anomalies" })).toContainText("Erreur de calcul");
  await accessible(page);
});

test("page Qualité : attente, causes, anomalies ouvertes ; exports et causes pour la direction", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Qualité" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Qualité");
  await expect(page.getByRole("heading", { name: /En attente de contrôle/ })).toBeVisible();
  await expect(page.getByRole("table", { name: "Anomalies par cause et par mois" })).toContainText(
    "Pièce manquante",
  );
  await accessible(page);

  // Traiter une anomalie ouverte à la main.
  const ouverte = page.getByRole("listitem").filter({ hasText: "Pièce manquante" }).first();
  await ouverte.getByRole("button", { name: "Acceptée telle quelle" }).click();
  await expect(messages(page)).toHaveText("Anomalie acceptée.");

  for (const route of ["/api/qualite/controles/export", "/api/qualite/anomalies/export"]) {
    const reponse = await page.request.get(`${route}?type=annee`);
    expect(reponse.status(), route).toBe(200);
    expect(reponse.headers()["content-type"]).toContain("text/csv");
  }

  await page.goto("/administration/causes-anomalie");
  const ajout = page.getByRole("form", { name: "Nouvelle cause d'anomalie" });
  // Libellé unique : la base de test garde les causes d'une exécution à l'autre.
  const libelle = `Mauvais exercice (exemple ${Date.now()})`;
  await ajout.getByLabel("Libellé").fill(libelle);
  await ajout.getByRole("button", { name: "Ajouter" }).click();
  await expect(messages(page)).toHaveText("Cause enregistrée.");
  await expect(page.getByRole("form", { name: `Modifier la cause ${libelle}` })).toBeVisible();
  await accessible(page);
});

test("un fiduciaire n'a ni la page Qualité ni ses exports", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/qualite");
  await expect(page).toHaveURL(/acces-refuse/);
  expect((await page.request.get("/api/qualite/anomalies/export")).status()).toBe(403);
});
