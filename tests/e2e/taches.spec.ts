import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** Phase 1, étape 6 : activités sur la fiche, tâches sur la fiche et dans « Mes tâches ». */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("un courtier ajoute une activité et une tâche sur une fiche, puis la traite depuis « Mes tâches »", async ({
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
  const nom = (await premiere.getByRole("link").textContent())?.trim() ?? "";
  await premiere.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nom);

  // Activité d'entité depuis l'onglet Historique.
  await page
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Activité" })
    .click();
  // L'ajout s'ouvre dans la fenêtre « Nouvelle activité ».
  await page.getByRole("button", { name: "Noter une activité" }).click();
  const fenetreActivite = page.getByRole("dialog", { name: "Nouvelle activité" });
  await fenetreActivite.getByLabel("Type d'activité").selectOption("appel");
  await fenetreActivite.getByLabel("Visibilité").selectOption("courtage");
  await fenetreActivite.getByLabel("Titre de l'activité").fill("Appel de suivi (e2e)");
  await fenetreActivite.getByLabel("Contenu").fill("Le client rappelle la semaine prochaine.");
  await fenetreActivite.getByRole("button", { name: "Ajouter l'activité" }).click();
  await expect(page.getByRole("status")).toHaveText("Activité ajoutée.");
  const activites = page.getByRole("list", { name: "Activités" });
  await expect(activites).toContainText("Appel de suivi (e2e)");
  await expect(activites).toContainText("Courtage");
  await accessible(page);

  // Tâche échue, priorité haute, depuis l'onglet Tâches.
  // Fenêtre guidée : titre, puis responsable et échéance, le reste sous « Plus d'options ».
  await page.getByRole("link", { name: "Tâches", exact: true }).click();
  await page.getByRole("button", { name: "Nouvelle tâche", exact: true }).click();
  const fenetre = page.getByRole("dialog");
  await fenetre.getByLabel("Titre de la tâche").fill("Relancer la police (e2e)");
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await fenetre.getByLabel("Échéance", { exact: true }).fill("2020-01-01");
  await fenetre.getByText("Plus d'options").click();
  await fenetre.getByLabel("Priorité", { exact: true }).selectOption("haute");
  await fenetre.getByLabel("Entité", { exact: true }).selectOption("courtage");
  await fenetre.getByRole("button", { name: "Créer la tâche" }).click();
  await expect(page.getByRole("status")).toHaveText("« Relancer la police (e2e) » créée.");
  const tachesClient = page.getByRole("list", { name: "Tâches du client" });
  await expect(tachesClient).toContainText("Relancer la police (e2e)");
  await expect(tachesClient).toContainText("Échue");
  await accessible(page);

  // « Mes tâches » : la tâche échue est en tête ; création rapide, puis transitions.
  await page.getByRole("link", { name: "Mes tâches" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mes tâches");
  const aFaire = page.getByRole("list", { name: "Mes tâches à faire" });
  await expect(aFaire.getByRole("listitem").first()).toContainText("Relancer la police (e2e)");
  await expect(aFaire.getByRole("listitem").first()).toContainText(nom);

  await page.getByRole("button", { name: "Nouvelle tâche", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Titre de la tâche").fill("Préparer le dossier (e2e)");
  await page.getByRole("dialog").getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Créer la tâche" }).click();
  await expect(page.getByRole("status")).toHaveText("« Préparer le dossier (e2e) » créée.");
  await expect(aFaire).toContainText("Préparer le dossier (e2e)");

  // Une action visible par ligne (« Terminer ») ; les autres dans le menu « ⋯ ».
  await page
    .locator("summary", { hasText: "Autres actions pour la tâche Préparer le dossier (e2e)" })
    .click();
  await page.getByRole("button", { name: "Commencer la tâche Préparer le dossier (e2e)" }).click();
  await expect(page.getByRole("status")).toHaveText("« Préparer le dossier (e2e) » en cours.");
  await expect(
    aFaire.getByRole("listitem").filter({ hasText: "Préparer le dossier (e2e)" }),
  ).toContainText("En cours");
  await page.getByRole("button", { name: "Terminer la tâche Préparer le dossier (e2e)" }).click();
  await expect(page.getByRole("status")).toHaveText("« Préparer le dossier (e2e) » terminée.");
  await expect(aFaire).not.toContainText("Préparer le dossier (e2e)");
  await expect(page.getByRole("list", { name: "Tâches terminées ou annulées" })).toContainText(
    "Préparer le dossier (e2e)",
  );
  await accessible(page);

  // Un collaborateur d'une autre entité (autre navigateur) ne voit ni l'activité ni la tâche d'entité.
  const autreContexte = await browser.newContext();
  const autre = await autreContexte.newPage();
  await seConnecter(autre, "fiduciaire@groupe-z.test");
  await attendreAccueil(autre, "Fabien");
  await autre.goto("/clients?tri=numero");
  await autre
    .getByRole("table")
    .getByRole("row")
    .filter({ has: autre.getByRole("link") })
    .first()
    .getByRole("link")
    .click();
  await autre
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Activité" })
    .click();
  await expect(autre.getByText("Appel de suivi (e2e)")).toHaveCount(0);
  await autre.getByRole("link", { name: "Tâches", exact: true }).click();
  await expect(autre.getByText("Relancer la police (e2e)")).toHaveCount(0);
  await autreContexte.close();
});
