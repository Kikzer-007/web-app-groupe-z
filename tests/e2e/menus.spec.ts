import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/** Recette phase 0 : un courtier, un fiduciaire et un informaticien voient chacun leur menu. */

async function libellesMenu(page: Page): Promise<string[]> {
  const nav = page.getByRole("navigation", { name: "Navigation principale" }).first();
  return (await nav.getByRole("link").allTextContents()).map((t) => t.trim());
}

const CAS = [
  {
    email: "courtier@groupe-z.test",
    prenom: "Claire",
    menu: [
      "Accueil",
      "Clients",
      "Mes tâches",
      "Demandes",
      "Pipeline",
      "Prospects",
      "Offres",
      "Échéances",
      "Collaborateurs",
      "Courtage",
    ],
    badge: "Courtage",
    interdit: "/fiduciaire",
  },
  {
    email: "fiduciaire@groupe-z.test",
    prenom: "Fabien",
    menu: [
      "Accueil",
      "Clients",
      "Mandats",
      "Avancement",
      "Mes tâches",
      "Demandes",
      "Ma semaine",
      "Pipeline",
      "Prospects",
      "Offres",
      "Échéances",
      "Validation",
      "Collaborateurs",
      "Fiduciaire",
    ],
    badge: "Fiduciaire",
    interdit: "/informatique",
  },
  {
    email: "informaticien@groupe-z.test",
    prenom: "Inès",
    menu: [
      "Accueil",
      "Clients",
      "Mes tâches",
      "Demandes",
      "Pipeline",
      "Prospects",
      "Offres",
      "Échéances",
      "Collaborateurs",
      "Informatique",
    ],
    badge: "Informatique",
    interdit: "/courtage",
  },
] as const;

for (const cas of CAS) {
  test(`${cas.prenom} voit son menu, son badge, et ne peut pas ouvrir ${cas.interdit}`, async ({
    page,
  }) => {
    await seConnecter(page, cas.email);
    await attendreAccueil(page, cas.prenom);
    expect(await libellesMenu(page)).toEqual(cas.menu);
    await expect(
      page.getByLabel("Entités accessibles").getByText(cas.badge, { exact: true }),
    ).toBeVisible();

    // Le volet de son entité s'ouvre et porte aria-current.
    await page.getByRole("link", { name: cas.badge, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${cas.badge.toLowerCase()}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(cas.badge);
    await expect(page.getByRole("link", { name: cas.badge, exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Une autre entité, tapée directement dans la barre d'adresse : 403.
    await page.goto(cas.interdit);
    await expect(page).toHaveURL(/\/acces-refuse\?permission=entite\./);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accès refusé");
  });
}

test("la direction voit les trois entités, le journal, les règles et les pièces", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  expect(await libellesMenu(page)).toEqual([
    "Accueil",
    "Clients",
    "Mandats",
    "Avancement",
    "Mes tâches",
    "Demandes",
    "Ma semaine",
    "Pipeline",
    "Prospects",
    "Offres",
    "Indicateurs commerciaux",
    "Échéances",
    "Collaborateurs",
    "Capacité",
    "Courtage",
    "Fiduciaire",
    "Informatique",
    "Cockpit",
    "Qualité",
    "Journal d'audit",
    "Règles d'automatisation",
    "Pièces du dossier permanent",
    "Référentiels",
    "Jours fériés",
    "Modèles de processus",
    "Listes de contrôle",
    "Catégories de demandes",
    "Paramètres commerciaux",
    "Finances internes",
  ]);
});

test("l'administrateur voit l'administration et aucune entité", async ({ page }) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  expect(await libellesMenu(page)).toEqual([
    "Accueil",
    "Collaborateurs",
    "Journal d'audit",
    "Administration",
    "Accès du groupe",
  ]);
  await page.goto("/courtage");
  await expect(page).toHaveURL(/\/acces-refuse/);
});

test("une page inconnue affiche la page 404 en français", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  const reponse = await page.goto("/cette-page-n-existe-pas");
  expect(reponse?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
});

test("le menu mobile s'ouvre au clavier et navigue", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  const bouton = page.getByRole("button", { name: "Ouvrir le menu" });
  await bouton.focus();
  await page.keyboard.press("Enter");
  const dialogue = page.getByRole("dialog");
  await expect(dialogue).toBeVisible();
  await dialogue.getByRole("link", { name: "Courtage" }).click();
  await expect(page).toHaveURL(/\/courtage$/);
  await expect(dialogue).toBeHidden();
});
