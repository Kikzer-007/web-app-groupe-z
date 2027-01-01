import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 2, étape 2.2 : vues tableau, par personne et calendrier de « Mes tâches ». */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("un courtier passe d'une vue à l'autre ; la vue est mémorisée et l'export la suit", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/taches");
  await page.getByRole("button", { name: "Nouvelle tâche", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Titre de la tâche").fill("Carte du tableau (e2e 2.2)");
  await page.getByRole("dialog").getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Créer la tâche" }).click();
  await expect(page.getByRole("status")).toHaveText("« Carte du tableau (e2e 2.2) » créée.");

  // Tableau : la carte se déplace par son menu.
  const vues = page.getByRole("navigation", { name: "Vues des tâches" });
  await vues.getByRole("link", { name: "Tableau" }).click();
  await expect(page).toHaveURL(/\/taches\?vue=tableau/);
  await expect(vues.getByRole("link", { name: "Tableau" })).toHaveAttribute("aria-current", "page");
  const aFaire = page.getByRole("list", { name: "Tâches À faire" });
  const carte = aFaire.getByRole("article", { name: "Carte du tableau (e2e 2.2)" });
  await expect(carte).toBeVisible();
  await accessible(page);
  await carte.getByText("Déplacer vers").click();
  await carte
    .getByRole("button", { name: "Commencer la tâche Carte du tableau (e2e 2.2)" })
    .click();
  await expect(page.getByRole("status")).toHaveText("« Carte du tableau (e2e 2.2) » en cours.");
  await expect(
    page
      .getByRole("list", { name: "Tâches En cours" })
      .getByRole("article", { name: "Carte du tableau (e2e 2.2)" }),
  ).toBeVisible();

  // Mémorisée : /taches sans paramètre rouvre le tableau.
  await page.goto("/taches");
  await expect(page.getByTestId("tableau-taches")).toBeVisible();

  // Par personne.
  await vues.getByRole("link", { name: "Par personne" }).click();
  await expect(page).toHaveURL(/vue=personne/);
  await expect(page.getByRole("table", { name: "Charge par personne" })).toContainText("Claire");
  await accessible(page);

  // Calendrier, filtré sur les tâches en cours ; l'export reprend la vue et les filtres.
  await vues.getByRole("link", { name: "Calendrier" }).click();
  await expect(page).toHaveURL(/vue=calendrier/);
  await page.getByLabel("Statut").selectOption("en_cours");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page).toHaveURL(/statut=en_cours/);
  await expect(page.getByRole("table", { name: /^Tâches de / })).toBeVisible();
  await accessible(page);
  await page.getByText("Exporter", { exact: true }).click();
  const csv = page.getByRole("list", { name: "Formats d'export" }).getByRole("link", {
    name: /CSV/,
  });
  await expect(csv).toHaveAttribute("href", /vue=calendrier.*statut=en_cours/);
  const reponse = await page.request.get((await csv.getAttribute("href")) ?? "");
  expect(reponse.status()).toBe(200);
  expect(await reponse.text()).toContain("Tâche;Statut");

  // Retour à la liste : les filtres suivent.
  await vues.getByRole("link", { name: "Liste" }).click();
  await expect(page.getByRole("list", { name: "Tâches sélectionnées" })).toContainText(
    "Carte du tableau (e2e 2.2)",
  );
  await page.getByRole("link", { name: "Réinitialiser", exact: true }).click();
  await expect(page.getByRole("list", { name: "Mes tâches à faire" })).toBeVisible();
});
