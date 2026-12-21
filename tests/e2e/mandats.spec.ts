import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * FMS lot 1, étape 1.3 : créer un mandat depuis la fiche client, l'activer,
 * régler prestations et équipe ; cloisonnement (le courtage ne le voit pas).
 * Client fictif sans mandat dans le seed : Z-000017 (Florence Saussure).
 */

const sansViolation = async (page: Page) => {
  await page.mouse.move(0, 0);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
};

async function ouvrirClient(page: Page, numero: string) {
  await page.goto(`/clients?q=${numero}`);
  await page.getByRole("table").getByRole("link").first().click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}/);
}

test("une fiduciaire crée un mandat, l'active et règle prestations et équipe", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await ouvrirClient(page, "Z-000017");
  await page
    .getByRole("navigation", { name: "Sections de la fiche" })
    .getByRole("link", { name: "Services" })
    .click();
  await expect(page.getByText("Aucun mandat en cours.")).toBeVisible();
  await page.getByRole("link", { name: "Créer un mandat" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nouveau mandat fiduciaire");
  // La fenêtre guidée s'ouvre d'elle-même, le client déjà choisi : responsable, prestations, récapitulatif.
  const creation = page.getByRole("dialog", { name: /^Nouveau mandat/ });
  await expect(creation.getByLabel("Responsable du mandat")).toHaveValue(/.+/);
  await creation.getByRole("button", { name: "Continuer" }).click();
  await creation.getByLabel("Tenue de comptabilité").check();
  await creation.getByLabel("Bouclement annuel").check();
  await creation.getByRole("button", { name: "Continuer" }).click();
  await expect(creation).toContainText("Tenue de comptabilité, Bouclement annuel");
  await sansViolation(page);
  await creation.getByRole("button", { name: "Créer le mandat" }).click();

  await expect(page.getByRole("status")).toHaveText("Mandat créé, en préparation.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Mandat M-\d{6}/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("En préparation");
  await expect(page.getByText("Tenue de comptabilité, Bouclement annuel")).toBeVisible();
  await expect(page.getByText("Prochaine étape : activer le mandat")).toBeVisible();
  await sansViolation(page);

  // Modification dans une fenêtre ; le volet TVA se ferme pour un client non assujetti.
  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  const modification = page.getByRole("dialog", { name: "Modifier le mandat" });
  await modification.getByLabel("Assujetti").selectOption("non");
  await expect(modification.getByLabel("Méthode")).toBeDisabled();
  await modification.getByLabel("Assujetti").selectOption("oui");
  await modification.getByLabel("Méthode").selectOption("tdfn");
  await modification.getByLabel("Début de l'exercice").selectOption({ label: "juillet" });
  await sansViolation(page);
  await modification.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Informations du mandat enregistrées.");
  await expect(page.getByText("juillet à juin")).toBeVisible();

  // Activation depuis le bandeau « Prochaine étape », confirmée avec la date de début.
  await page.getByRole("button", { name: "Activer le mandat" }).click();
  const activation = page.getByRole("alertdialog", { name: "Activer le mandat ?" });
  await activation.getByLabel("Début du mandat").fill("2027-01-01");
  await activation.getByRole("button", { name: "Activer le mandat" }).click();
  await expect(page.getByRole("status")).toHaveText("Mandat activé.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Actif");

  // Terminer se confirme et annonce que c'est définitif (on n'y va pas).
  await page.getByRole("button", { name: "Terminer", exact: true }).click();
  const fin = page.getByRole("alertdialog", { name: "Terminer le mandat ?" });
  await expect(fin).toContainText("C'est définitif");
  await expect(fin.getByLabel("Pourquoi terminer ce mandat ?")).toBeVisible();
  await fin.getByRole("button", { name: "Ne rien faire" }).click();
  await expect(fin).toBeHidden();

  // Prestations : les salaires restent au client.
  await page.getByRole("link", { name: /^Prestations/ }).click();
  await page.getByRole("button", { name: "Ajouter une prestation" }).click();
  const ajout = page.getByRole("dialog", { name: "Ajouter une prestation" });
  await expect(ajout.getByLabel("Prestation", { exact: true })).toHaveValue("");
  await ajout
    .getByLabel("Prestation", { exact: true })
    .selectOption({ label: "Gestion des salaires" });
  await ajout.getByLabel("Réalisée par").selectOption("client");
  await ajout.getByRole("button", { name: "Ajouter la prestation" }).click();
  await expect(page.getByRole("status")).toHaveText("Prestation « Gestion des salaires » ajoutée.");
  const prestations = page.getByRole("table", { name: "Prestations du mandat" });
  await expect(prestations.getByRole("row", { name: /Gestion des salaires/ })).toContainText(
    "Le client",
  );
  await sansViolation(page);

  // Équipe : un collaborateur rejoint le mandat ; le responsable ne se retire pas.
  await page.getByRole("link", { name: /^Équipe/ }).click();
  const equipe = page.getByRole("table", { name: "Équipe du mandat" });
  await expect(equipe.getByRole("row", { name: /Fabien Fiduciaire/ })).toContainText("Responsable");
  await expect(
    equipe.getByRole("row", { name: /Fabien Fiduciaire/ }).getByRole("button"),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Ajouter un membre" }).click();
  const nouveauMembre = page.getByRole("dialog", { name: "Ajouter un membre" });
  const personne = nouveauMembre.getByRole("combobox", { name: "Collaborateur" });
  await expect(personne).toHaveValue("");
  await expect(nouveauMembre.getByRole("radio", { name: "Collaborateur" })).toBeChecked();
  await personne.selectOption({ label: "Beyeler Lucas" });
  await nouveauMembre.getByRole("button", { name: "Ajouter à l'équipe" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Lucas Beyeler rejoint l'équipe (collaborateur).",
  );
  await expect(equipe.getByRole("row", { name: /Lucas Beyeler/ })).toContainText("Collaborateur");
  await sansViolation(page);

  // L'historique est en bas de l'aperçu.
  await page
    .getByRole("navigation", { name: "Sections du mandat" })
    .getByRole("link", { name: "Aperçu" })
    .click();
  const historique = page.getByRole("table", { name: "Historique du mandat" });
  await expect(historique).toContainText("Mandat : création");
  await expect(historique).toContainText("Équipe : ajout");

  // Résumé dans l'onglet Fiduciaire du client.
  await page.getByRole("navigation", { name: "Fil d'Ariane" }).getByRole("link").nth(1).click();
  await expect(page.getByText(/Nous nous occupons de :.*Tenue de comptabilité/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Mandat M-\d{6}/ })).toBeVisible();
  // Les affectations fiduciaires suivent l'équipe du mandat (étape 1.4).
  await expect(
    page.getByText(
      "Affectations : Fabien Fiduciaire (conseiller principal), Lucas Beyeler (conseiller)",
    ),
  ).toBeVisible();
});

test("« Nouveau mandat » part du portefeuille, client à choisir", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  // Sans client, l'ancienne adresse ouvre la fenêtre du portefeuille à l'étape « Client ».
  await page.goto("/mandats/nouveau");
  await expect(page).toHaveURL(/\/mandats\?nouveau=1/);
  const creation = page.getByRole("dialog", { name: /^Nouveau mandat/ });
  await expect(creation).toContainText("Étape 1 sur 4");
  await expect(creation.getByLabel("Client", { exact: true })).toHaveValue("");
  // « Continuer » refuse d'avancer sans client.
  await creation.getByRole("button", { name: "Continuer" }).click();
  await expect(creation).toContainText("Étape 1 sur 4");
  await sansViolation(page);
  await creation.getByRole("button", { name: "Annuler" }).click();
  await expect(creation).toBeHidden();
  await expect(page.getByRole("button", { name: "Nouveau mandat" })).toBeVisible();
});

test("un courtier ne voit pas les mandats ; une adresse directe est refusée", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await ouvrirClient(page, "Z-000001");
  await page.goto(`${page.url().split("?")[0]}?onglet=fiduciaire`);
  await page.getByRole("link", { name: /Mandat M-\d{6}/ }).click();
  await page.waitForURL(/\/mandats\/[0-9a-f-]{36}/);
  const adresse = page.url().split("?")[0]!;

  await page.context().clearCookies();
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto(adresse);
  await expect(page).toHaveURL(/acces-refuse/);
});

test("le portefeuille filtre les mandats, s'exporte et alimente l'accueil", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await expect(page.getByText(/Vous ne faites partie|mandats? en cours/)).toBeVisible();

  await page.getByRole("link", { name: "Mandats", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mandats");
  await page.getByRole("link", { name: "Tous les mandats" }).click();
  const portefeuille = page.getByRole("table", { name: "Portefeuille des mandats" });
  await expect(portefeuille.getByRole("row")).not.toHaveCount(1);
  await sansViolation(page);

  await page.getByLabel("Statut").selectOption("suspendu");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page).toHaveURL(/statut=suspendu/);
  await expect(portefeuille.getByRole("row")).toHaveCount(2);
  await expect(portefeuille).toContainText("Suspendu");

  const reponse = await page.request.get("/api/mandats/export?vue=tous&statut=suspendu");
  expect(reponse.status()).toBe(200);
  expect(reponse.headers()["content-type"]).toContain("text/csv");
  const lignes = (await reponse.text()).trim().split("\r\n");
  expect(lignes).toHaveLength(2);
  expect(lignes[1]).toMatch(/^M-\d{6};.*;Suspendu;/);

  // Le courtage n'a ni le menu ni l'export.
  await page.context().clearCookies();
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByRole("link", { name: "Mandats", exact: true })).toHaveCount(0);
  expect((await page.request.get("/api/mandats/export")).status()).toBe(403);
});
