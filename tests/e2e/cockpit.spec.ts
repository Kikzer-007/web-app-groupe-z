import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attendreAccueil, seConnecter } from "./aide";

/** FMS lot 4, étape 4.0 : carte « Ma capacité » et jours fériés. */

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

const messages = (page: Page) => page.getByRole("main").getByRole("status");

test("un fiduciaire voit sa capacité à l'accueil ; un courtier non", async ({ page }) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await expect(page.getByText("Ma capacité", { exact: true })).toBeVisible();
  await expect(page.getByText("Cette semaine", { exact: true })).toBeVisible();
  await expect(page.getByText("Taux productif", { exact: true })).toBeVisible();
  await expect(page.getByText("cible 75 %")).toBeVisible();
  await expect(page.getByRole("meter", { name: "Heures saisies cette semaine" })).toBeVisible();
  await accessible(page);
  // Un fiduciaire ne tient pas les jours fériés.
  expect((await page.request.get("/administration/jours-feries")).url()).toMatch(/acces-refuse/);

  await page.context().clearCookies();
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByText("Ma capacité", { exact: true })).toHaveCount(0);
});

test("la direction tient les jours fériés", async ({ page }) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Jours fériés" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jours fériés");
  // Le seed a chargé l'année en cours ; l'année suivante s'ajoute d'un clic, sans doublon.
  const annee = new Date().getUTCFullYear() + 1;
  await page.getByRole("link", { name: String(annee), exact: true }).click();
  await page.getByRole("button", { name: `Ajouter les jours fériés vaudois ${annee}` }).click();
  await expect(messages(page)).toHaveText(/jour\(s\) férié\(s\) vaudois ajouté\(s\)/);
  await expect(page.getByRole("cell", { name: "Lundi du Jeûne fédéral" })).toBeVisible();
  await accessible(page);
  // Export de l'année affichée (recette du lot 4, plan § 8).
  const csv = await page.request.get(`/api/administration/jours-feries/export?annee=${annee}`);
  expect(csv.status()).toBe(200);
  const lignes = (await csv.text()).trimEnd().split("\r\n");
  expect(lignes[0]).toContain("Libellé");
  expect(lignes.some((l) => l.includes("Lundi du Jeûne fédéral"))).toBe(true);

  const ajout = page.getByRole("form", { name: "Ajouter un jour férié" });
  await ajout.getByLabel("Date").fill(`${annee}-12-31`);
  await ajout.getByLabel("Libellé").fill("Fermeture de fin d'année (exemple)");
  await ajout.getByRole("button", { name: "Ajouter" }).click();
  await expect(messages(page)).toHaveText("Jour férié ajouté.");
  await ajout.getByLabel("Date").fill(`${annee}-12-31`);
  await ajout.getByLabel("Libellé").fill("Doublon");
  await ajout.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Ce jour férié existe déjà pour ce canton.",
  );
  await page.getByText("Modifier", { exact: true }).last().click();
  await page.getByRole("button", { name: "Supprimer Fermeture de fin d'année (exemple)" }).click();
  await expect(messages(page)).toHaveText("Jour férié supprimé.");
});

test("la direction lit la grille de capacité, ouvre une case, règle les seuils et exporte", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Capacité" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Capacité");
  const grille = page.getByRole("table");
  await expect(grille.getByRole("columnheader", { name: /en cours/ })).toBeVisible();
  await expect(grille.getByRole("columnheader")).toHaveCount(13);
  await accessible(page);

  // Le back-office a une semaine chargée la semaine prochaine (seed).
  await grille
    .getByRole("link", { name: /^Bastien Backoffice, semaine du .* surcharge$/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: /Bastien Backoffice · semaine du/ }),
  ).toBeVisible();
  await expect(page.getByText("Charge prévue (tâches)")).toBeVisible();
  await accessible(page);
  await page.getByRole("link", { name: "Fermer le détail" }).click();
  await expect(page.getByRole("heading", { name: /semaine du/ })).toHaveCount(0);

  const seuils = page.getByRole("form", { name: "Seuils de charge" });
  await seuils.getByLabel("Sous-occupation (%)").fill("120");
  await seuils.getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "La sous-occupation doit rester sous la surcharge.",
  );
  await seuils.getByLabel("Surcharge (%)").fill("115");
  await seuils.getByLabel("Sous-occupation (%)").fill("60");
  await seuils.getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(messages(page)).toHaveText("Seuils enregistrés.");
  await expect(seuils.getByLabel("Surcharge (%)")).toHaveValue("115");
  await seuils.getByLabel("Surcharge (%)").fill("110");
  await seuils.getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(messages(page)).toHaveText("Seuils enregistrés.");

  const export_ = await page.request.get("/api/cockpit/capacite/export?format=csv");
  expect(export_.status()).toBe(200);
  const csv = await export_.text();
  expect(csv).toContain("Charge prévue (h)");
  expect(csv).not.toMatch(/vacances|maladie/i);
});

test("un responsable d'équipe voit la capacité de son équipe, sans export ni seuils", async ({
  page,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/collaborateurs");
  await page.getByRole("link", { name: "Capacité" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Capacité");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByText("Exporter", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Seuils de charge" })).toHaveCount(0);
  expect((await page.request.get("/api/cockpit/capacite/export")).status()).toBe(403);

  await page.context().clearCookies();
  await seConnecter(page, "backoffice@groupe-z.test");
  await attendreAccueil(page, "Bastien");
  expect((await page.request.get("/collaborateurs/capacite")).url()).toMatch(/acces-refuse/);
});

test("la direction ouvre le Cockpit : tuiles, année précédente, période, export", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Cockpit" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cockpit");
  for (const groupe of ["Finances", "Opérations", "Capacité", "Portefeuille"]) {
    await expect(page.getByRole("heading", { level: 2, name: groupe })).toBeVisible();
  }
  await expect(
    page.getByRole("link", { name: /^Tâches en retard : .*, ouvrir la liste$/ }),
  ).toBeVisible();
  await expect(page.getByText(/cible 75 %/)).toBeVisible();
  await accessible(page);

  await page.getByLabel("Période", { exact: true }).selectOption("trimestre");
  await page.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(/type=trimestre/);
  await expect(page.getByRole("heading", { level: 2, name: /trimestre/ })).toBeVisible();
  await page.getByRole("link", { name: /^Période précédente/ }).click();
  await expect(page.getByText(/trimestre \d{4} : /).first()).toBeVisible();

  await page.getByRole("link", { name: /^Mandats à compléter : / }).click();
  await expect(page).toHaveURL(/\/mandats\?vue=tous&incomplets=1/);

  const export_ = await page.request.get("/api/cockpit/export?format=csv&type=annee");
  expect(export_.status()).toBe(200);
  const csv = await export_.text();
  expect(csv).toContain("Valeur année précédente");
  expect(csv).toContain("Taux productif");
});

test("un responsable d'équipe voit le cockpit de son équipe, sans finances ; les autres non", async ({
  page,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/collaborateurs");
  await page.getByRole("link", { name: "Cockpit de l'équipe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cockpit");
  await expect(page.getByRole("heading", { level: 2, name: "Opérations" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Capacité" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Finances" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Portefeuille" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "À décider" })).toHaveCount(0);
  await accessible(page);
  expect((await page.request.get("/api/cockpit/export")).status()).toBe(403);

  await page.context().clearCookies();
  await seConnecter(page, "backoffice@groupe-z.test");
  await attendreAccueil(page, "Bastien");
  expect((await page.request.get("/cockpit")).url()).toMatch(/acces-refuse/);
});

test("l'aide à l'affectation propose sans décider : matrice, équipe d'un mandat, tâche", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");

  // Depuis la matrice des compétences : une colonne ouvre le classement.
  await page.goto("/collaborateurs/competences?entite=fiduciaire");
  await page
    .getByRole("link", { name: /^Qui est disponible pour / })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Qui est disponible pour /);
  await expect(page.getByRole("heading", { name: "Personnes compétentes" })).toBeVisible();
  await expect(
    page.getByText(/h libres sur 4 semaines|Complet sur 4 semaines/).first(),
  ).toBeVisible();
  await accessible(page);

  // Équipe d'un mandat : « Proposer » remplit le formulaire, rien n'est ajouté.
  await page.goto("/mandats?vue=tous&q=Geisendorf");
  await page.getByRole("link", { name: "Geisendorf et Funk SA" }).first().click();
  await page.waitForURL(/\/mandats\/[0-9a-f-]{36}/);
  await page.getByRole("link", { name: /^Équipe/ }).click();
  await page.getByRole("button", { name: "Ajouter un membre" }).click();
  const propositions = page.getByRole("region", { name: "Propositions" });
  await expect(propositions).toBeVisible();
  const membres = await page.locator("table[aria-label='Équipe du mandat'] tr").count();
  const proposer = propositions.getByRole("link", { name: /^Proposer / }).first();
  const nom = ((await proposer.getAttribute("aria-label")) ?? "").replace(/^Proposer /, "");
  await proposer.click();
  await expect(page).toHaveURL(/propose=/);
  await expect(page.locator("#nouveau-membre option:checked")).toHaveText(
    new RegExp(nom.split(" ").reverse().join(" ")),
  );
  // La fenêtre s'est rouverte, la personne présélectionnée ; le tableau n'a pas bougé.
  await expect(page.getByRole("dialog", { name: "Ajouter un membre" })).toBeVisible();
  await expect(page.locator("table[aria-label='Équipe du mandat'] tr")).toHaveCount(membres);
  await accessible(page);

  // Fiche d'une tâche ouverte : propositions de responsable.
  await page.context().clearCookies();
  await seConnecter(page, "backoffice@groupe-z.test");
  await attendreAccueil(page, "Bastien");
  await page.goto("/taches");
  await page.getByRole("link", { name: "Bouclement à préparer (exemple 1)" }).first().click();
  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Propositions de responsable" })).toBeVisible();
  await accessible(page);
});
