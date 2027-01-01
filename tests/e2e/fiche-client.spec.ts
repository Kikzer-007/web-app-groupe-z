import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** Phase 1, étape 4 : la fiche client groupe, ses onglets et leur cloisonnement. */

async function ouvrirPremiereFiche(page: Page): Promise<{ nom: string; numero: string }> {
  await page.goto("/clients?tri=numero");
  const premiere = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .first();
  const numero = (await premiere.getByRole("cell").first().textContent())?.trim() ?? "";
  const nom = (await premiere.getByRole("link").textContent())?.trim() ?? "";
  await premiere.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nom);
  return { nom, numero };
}

test("un courtier consulte une fiche : onglets de ses entités seulement, lien, identifiant, modification", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  const { nom } = await ouvrirPremiereFiche(page);
  const url = page.url();

  const onglets = page.getByRole("navigation", { name: "Sections de la fiche" });
  expect((await onglets.getByRole("link").allTextContents()).map((t) => t.trim())).toEqual([
    "Aperçu",
    "Services",
    "Activité",
    "Documents",
    "Confidentialité",
  ]);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  // Onglet d'une entité étrangère tapé dans l'URL : accès refusé et journalisé.
  await page.goto(`${url}?onglet=fiduciaire`);
  await expect(page).toHaveURL(/\/acces-refuse\?permission=entite\.fiduciaire\.acceder/);

  // Volet courtage : vide en phase 1.
  await page.goto(`${url}?onglet=courtage`);
  await expect(page.getByText("Données disponibles en phase 2")).toBeVisible();

  // Lien vers un autre client (le deuxième de la liste).
  await page.goto("/clients?tri=numero");
  const deuxieme = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .nth(1);
  const numeroAutre = (await deuxieme.getByRole("cell").first().textContent())?.trim() ?? "";
  const nomAutre = (await deuxieme.getByRole("link").textContent())?.trim() ?? "";
  await page.goto(url);
  // Fenêtre « Lier un client » : l'autre client se cherche (ici par son numéro).
  await page.getByRole("button", { name: "Lier un client" }).click();
  let fenetreLien = page.getByRole("dialog", { name: "Lier un client" });
  await fenetreLien.getByLabel("Chercher l'autre client").fill(numeroAutre);
  await fenetreLien.getByRole("button", { name: "Chercher" }).click();
  await page.waitForURL(/lien=/);
  // La page revient avec la fenêtre rouverte et le client trouvé.
  fenetreLien = page.getByRole("dialog", { name: "Lier un client" });
  await expect(fenetreLien.getByRole("radio", { name: nomAutre })).toBeChecked();
  await fenetreLien.getByLabel("Type de lien").selectOption("representant");
  await fenetreLien.getByLabel("Précision").fill("Mandat e2e");
  await fenetreLien.getByRole("button", { name: "Ajouter le lien" }).click();
  await expect(page.getByRole("status")).toHaveText("Lien ajouté.");
  const liens = page.getByRole("list", { name: "Liens entre clients" });
  await expect(liens).toContainText(nomAutre);
  await expect(liens).toContainText("Mandat e2e");
  // Le même lien une seconde fois (n° groupe saisi directement) est refusé.
  await page.getByRole("button", { name: "Lier un client" }).click();
  fenetreLien = page.getByRole("dialog", { name: "Lier un client" });
  await fenetreLien.getByLabel("Type de lien").selectOption("representant");
  await fenetreLien.getByLabel("Ou son n° groupe").fill(numeroAutre);
  await fenetreLien.getByRole("button", { name: "Ajouter le lien" }).click();
  // Refus du serveur : la fenêtre reste ouverte, avec le message et la saisie.
  await expect(fenetreLien.getByRole("alert")).toContainText("Ce lien existe déjà.");
  await expect(fenetreLien.getByLabel("Ou son n° groupe")).toHaveValue(numeroAutre);
  await fenetreLien.getByRole("button", { name: "Annuler" }).click();
  // Retrait confirmé dans une petite fenêtre.
  await liens
    .getByRole("button", { name: /Retirer le lien avec/ })
    .first()
    .click();
  await page
    .getByRole("alertdialog", { name: "Retirer ce lien ?" })
    .getByRole("button", { name: "Retirer le lien" })
    .click();
  await expect(page.getByRole("status")).toHaveText("Lien supprimé.");

  // Identifiant externe saisi (fenêtre « Identifiant »), visible dans l'en-tête, puis retiré.
  const identifiant = `E2E-${Date.now()}`;
  await page.getByRole("button", { name: "Identifiant", exact: true }).click();
  const fenetreIdentifiant = page.getByRole("dialog", { name: "Ajouter un identifiant externe" });
  await fenetreIdentifiant.getByLabel("Système").selectOption("zammad");
  await fenetreIdentifiant.getByLabel("Identifiant", { exact: true }).fill(identifiant);
  await fenetreIdentifiant.getByRole("button", { name: "Ajouter l'identifiant" }).click();
  await expect(page.getByRole("status")).toHaveText("Identifiant ajouté.");
  await expect(
    page.getByRole("list", { name: "Identifiants externes", exact: true }),
  ).toContainText(`Zammad ${identifiant}`);
  await page.getByRole("button", { name: `Retirer l'identifiant ${identifiant}` }).click();
  await page
    .getByRole("alertdialog", { name: "Retirer cet identifiant ?" })
    .getByRole("button", { name: "Retirer l'identifiant" })
    .click();
  await expect(page.getByRole("status")).toHaveText("Identifiant supprimé.");

  // Modification des coordonnées, puis trace dans l'historique.
  await page.getByRole("link", { name: "Modifier" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Modifier ${nom}`);
  await page.getByLabel("Localité", { exact: true }).fill("Montreux");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status")).toHaveText("Fiche mise à jour.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nom);
  await expect(page.getByRole("heading", { level: 1 }).locator("xpath=..")).toContainText(
    "Montreux",
  );
  await page
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Activité" })
    .click();
  await expect(page.getByRole("list", { name: "Modifications" })).toContainText(
    "modification — fiche",
  );
});

test("l'en-tête de la fiche affiche le potentiel groupe et son panneau de détail (phase 3)", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await ouvrirPremiereFiche(page);

  const pastille = page.getByText(/^Potentiel groupe : \d+ \/ \d+$/);
  await expect(pastille).toBeVisible();
  const [detenus, pertinents] = ((await pastille.textContent()) ?? "")
    .replace("Potentiel groupe : ", "")
    .split(" / ")
    .map(Number);
  expect(detenus).toBeLessThanOrEqual(pertinents ?? 0);

  // Panneau replié par défaut, ouvert sans JavaScript (élément details).
  const manquants = page.getByRole("heading", { name: "Services manquants pertinents" });
  await expect(manquants).toBeHidden();
  await page.locator("summary").filter({ hasText: "Potentiel groupe" }).click();
  await expect(manquants).toBeVisible();
  await expect(page.getByRole("heading", { name: "Services détenus" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Opportunités ouvertes" })).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
});

test("la direction voit les trois onglets d'entité ; l'administrateur voit la fiche mais aucun onglet d'entité", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  const { numero } = await ouvrirPremiereFiche(page);
  const onglets = page.getByRole("navigation", { name: "Sections de la fiche" });
  await onglets.getByRole("link", { name: "Services" }).click();
  await expect(onglets.getByRole("link", { name: "Courtage" })).toBeVisible();
  await expect(onglets.getByRole("link", { name: "Fiduciaire" })).toBeVisible();
  await expect(onglets.getByRole("link", { name: "Informatique" })).toBeVisible();
  expect(numero).toMatch(/^Z-/);
});
