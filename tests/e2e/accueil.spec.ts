import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** Phase 1, étape 9 : l'accueil collaborateur. */

test("un courtier retrouve sur l'accueil ses tâches échues en premier, ses derniers clients et la recherche rapide", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByText("Aucune fiche consultée pour l'instant.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ouvrir un client" })).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Deux fiches ouvertes : la dernière consultée remonte en premier.
  await page.goto("/clients?tri=numero");
  const lignes = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") });
  const premierNom = (await lignes.nth(0).getByRole("link").textContent())?.trim() ?? "";
  const premierNumero = (await lignes.nth(0).getByRole("cell").first().textContent())?.trim() ?? "";
  const secondNom = (await lignes.nth(1).getByRole("link").textContent())?.trim() ?? "";
  await lignes.nth(0).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(premierNom);
  await page.goto("/clients?tri=numero");
  await lignes.nth(1).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(secondNom);

  // Deux tâches : l'échue passe devant celle sans échéance.
  // « Créer une tâche » (accueil) ouvre directement la fenêtre de création.
  await page.getByRole("link", { name: "Accueil", exact: true }).click();
  await page.getByRole("link", { name: /Créer une tâche/ }).click();
  await expect(page).toHaveURL(/\/taches\?nouvelle=1/);
  const fenetre = page.getByRole("dialog");
  await fenetre.getByLabel("Titre de la tâche").fill("Tâche sans échéance (accueil)");
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await fenetre.getByRole("button", { name: "Créer la tâche" }).click();
  await expect(page.getByRole("status")).toHaveText("« Tâche sans échéance (accueil) » créée.");
  await page.getByRole("button", { name: "Nouvelle tâche", exact: true }).click();
  await fenetre.getByLabel("Titre de la tâche").fill("Tâche échue (accueil)");
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await fenetre.getByLabel("Échéance", { exact: true }).fill("2020-01-01");
  await fenetre.getByRole("button", { name: "Créer la tâche" }).click();
  await expect(page.getByRole("status")).toHaveText("« Tâche échue (accueil) » créée.");

  await page.getByRole("link", { name: "Accueil", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("2 tâches ouvertes, dont 1 échue.")).toBeVisible();
  const taches = page.getByRole("list", { name: "Mes tâches" }).getByRole("listitem");
  await expect(taches).toHaveCount(2);
  await expect(taches.nth(0)).toContainText("Tâche échue (accueil)");
  await expect(taches.nth(0)).toContainText("Échue");
  await expect(taches.nth(1)).toContainText("Tâche sans échéance (accueil)");
  // Enfants directs : chaque ligne contient la liste des badges d'entités.
  const derniers = page.getByRole("list", { name: "Derniers clients consultés" }).locator("> li");
  await expect(derniers).toHaveCount(2);
  await expect(derniers.nth(0)).toContainText(secondNom);
  await expect(derniers.nth(1)).toContainText(premierNom);
  await expect(page.getByRole("link", { name: "Toutes mes tâches" })).toHaveAttribute(
    "href",
    "/taches",
  );
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Terminer la tâche depuis l'accueil ramène sur l'accueil.
  await taches
    .nth(0)
    .getByRole("button", { name: /^Terminer/ })
    .click();
  await expect(page).toHaveURL(/^[^?]*\/\?message=/);
  await expect(page.getByRole("status")).toHaveText("« Tâche échue (accueil) » terminée.");
  await expect(page.getByText("1 tâche ouverte.")).toBeVisible();

  // Recherche rapide : vers la liste filtrée.
  await page.getByLabel("Rechercher un client").fill(premierNumero);
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients\\?q=${encodeURIComponent(premierNumero)}`));
  await expect(page.getByRole("table").getByRole("link", { name: premierNom })).toBeVisible();
});

test("l'administrateur n'a ni clients ni tâches sur l'accueil", async ({ page }) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await expect(page.getByLabel("Rechercher un client")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ouvrir un client" })).toHaveCount(0);
  await expect(page.getByText("Utilisez le menu pour accéder à l'administration.")).toBeVisible();
});
