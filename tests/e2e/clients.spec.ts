import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 1, étape 2 : la liste des clients. Les données fictives sont
 * déterministes mais on lit la première ligne plutôt que de figer un nom.
 */

async function lignes(page: Page) {
  return page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") });
}

test("un courtier cherche un client par nom approximatif, numéro et filtre d'entité", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.getByRole("link", { name: "Clients" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Clients");
  await expect(page.getByRole("navigation", { name: "Pagination" })).toContainText("1–25 sur");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  const premiere = (await lignes(page)).first();
  const numero = (await premiere.getByRole("cell").first().textContent())?.trim() ?? "";
  const nom = (await premiere.getByRole("link").textContent())?.trim() ?? "";
  expect(numero).toMatch(/^Z-\d{6}$/);

  // Par numéro groupe, sans le préfixe.
  await page.getByLabel("Recherche", { exact: true }).fill(String(Number(numero.slice(2))));
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(/\/clients\?q=/);
  await expect(await lignes(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: nom })).toBeVisible();

  // Par nom sans accents et avec une lettre manquante.
  const approximatif = nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^(\w)(\w)/, "$1");
  await page.getByLabel("Recherche", { exact: true }).fill(approximatif);
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page.getByRole("link", { name: nom })).toBeVisible();

  // Filtre entité : toutes les lignes portent le badge Courtage.
  await page.getByLabel("Recherche", { exact: true }).fill("");
  await page.getByLabel("Entité", { exact: true }).selectOption("courtage");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(/entite=courtage/);
  const total = await (await lignes(page)).count();
  expect(total).toBeGreaterThan(0);
  await expect(
    page.getByRole("list", { name: /^Entités de / }).filter({ hasText: "Courtage" }),
  ).toHaveCount(total);

  // Pagination par liens.
  await page.goto("/clients");
  await page.getByRole("link", { name: "Suivante" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("navigation", { name: "Pagination" })).toContainText("page 2 sur");
});

test("le filtre « Potentiel élevé » ne garde que les clients au potentiel groupe élevé (phase 3)", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/clients");
  await expect(page.getByRole("columnheader", { name: "Potentiel" })).toBeVisible();
  // Chaque ligne porte un score « n / m » et son niveau (texte pour lecteur d'écran).
  const total = await (await lignes(page)).count();
  expect(total).toBeGreaterThan(0);
  await expect(page.getByRole("table").getByText(/^Potentiel (faible|moyen|élevé) :/)).toHaveCount(
    total,
  );

  await page.getByLabel("Potentiel", { exact: true }).selectOption("eleve");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page).toHaveURL(/potentiel=eleve/);
  const eleves = await (await lignes(page)).count();
  expect(eleves).toBeGreaterThan(0);
  await expect(page.getByRole("table").getByText(/^Potentiel élevé :/)).toHaveCount(eleves);
  await expect(page.getByLabel("Potentiel", { exact: true })).toHaveValue("eleve");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
});

test("un administrateur n'a pas la liste des clients", async ({ page }) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await expect(page.getByRole("link", { name: "Clients" })).toHaveCount(0);
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/acces-refuse\?permission=client\.lire/);
});
