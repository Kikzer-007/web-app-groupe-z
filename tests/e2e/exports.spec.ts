import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * FMS lot 2, étape 2.0 : menu « Exporter » (CSV ou Excel) sur les listes,
 * permission vérifiée par le serveur.
 */

test("la direction exporte les clients en Excel et en CSV depuis le menu", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.goto("/clients?statut=actif");

  await page.getByText("Exporter", { exact: true }).click();
  const formats = page.getByRole("list", { name: "Formats d'export" });
  await expect(formats.getByRole("link", { name: /Excel/ })).toHaveAttribute(
    "href",
    "/api/clients/export?statut=actif&format=xlsx",
  );
  const violations = (
    await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()
  ).violations;
  expect(violations).toEqual([]);

  const telechargement = page.waitForEvent("download");
  await formats.getByRole("link", { name: /Excel/ }).click();
  expect((await telechargement).suggestedFilename()).toMatch(/^clients-\d{4}-\d{2}-\d{2}\.xlsx$/);

  const xlsx = await page.request.get("/api/clients/export?statut=actif&format=xlsx");
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()["content-type"]).toContain("spreadsheetml.sheet");
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");

  const csv = await page.request.get("/api/clients/export?statut=actif");
  expect(csv.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  const lignes = (await csv.text()).trimEnd().split("\r\n");
  expect(lignes[0]).toBe(
    "﻿N° groupe;Nom;Type;Statut;NPA;Localité;E-mail;IDE;Entités;Conseillers principaux;Potentiel",
  );
  expect(lignes.slice(1).every((l) => l.includes(";Actif;"))).toBe(true);

  const journal = await page.request.get("/api/journal/export?action=lecture&ressource=client");
  expect(await journal.text()).toContain(";lecture;client;export-csv;");
});

test("un courtier exporte ses tâches mais pas la liste des clients", async ({ page }) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/clients");
  await expect(page.getByText("Exporter", { exact: true })).toHaveCount(0);
  expect((await page.request.get("/api/clients/export")).status()).toBe(403);

  await page.goto("/taches");
  await expect(page.getByText("Exporter", { exact: true })).toBeVisible();
  const taches = await page.request.get("/api/taches/export?format=xlsx");
  expect(taches.status()).toBe(200);
  expect(taches.headers()["content-disposition"]).toMatch(/taches-\d{4}-\d{2}-\d{2}\.xlsx/);
});
