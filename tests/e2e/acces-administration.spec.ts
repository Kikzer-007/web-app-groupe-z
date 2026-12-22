import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * FMS lot 0, étape 0.5 : écrans d'administration des accès (matrice, fiche
 * d'accès, rôles, modules, comptes, revue).
 */

const bd = new Pool({ connectionString: process.env["DATABASE_URL_MIGRATION"], max: 1 });

test.afterAll(async () => {
  // Quoi qu'il arrive, le module essayé est rendu actif.
  await bd.query(`UPDATE module SET actif = true WHERE code = 'pipeline'`);
  await bd.end();
});

const sansViolation = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

test("l'administrateur lit la matrice, restreint une permission et exporte la revue", async ({
  page,
}) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");

  await page.goto("/administration/acces?entite=courtage");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matrice des accès");
  const ligne = page.getByRole("row", { name: /Courtier Claire/ });
  await expect(ligne).toContainText("Gestion");
  await sansViolation(page);
  // Un administrateur ne voit pas le super-administrateur.
  await page.goto("/administration/acces");
  await expect(page.getByRole("row", { name: /Super Sam/ })).toHaveCount(0);

  // Fiche d'accès : restreindre « consulter les collaborateurs », que l'administrateur détient.
  await page.goto("/administration/acces?entite=courtage");
  await page.getByRole("link", { name: "Courtier Claire" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Claire Courtier");
  await expect(page.getByRole("table", { name: "Droits effectifs" })).toContainText(
    "par le rôle Courtier",
  );
  await page.getByRole("button", { name: "Restreindre une permission" }).click();
  const fenetre = page.getByRole("dialog", { name: "Restreindre une permission" });
  await fenetre.getByLabel("Permission à retirer").selectOption({ value: "utilisateur.lire" });
  await fenetre.getByLabel("Motif").fill("Essai de restriction");
  await fenetre.getByRole("button", { name: "Restreindre", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Permission « Consulter les collaborateurs » restreinte.",
  );
  const lignePermission = page
    .getByRole("table", { name: "Droits effectifs" })
    .getByRole("row", { name: /Consulter les collaborateurs/ });
  await expect(lignePermission).toContainText("Restreinte");
  await expect(page.getByRole("table", { name: "Historique des accès" })).toContainText(
    "restriction « Consulter les collaborateurs » (Essai de restriction)",
  );
  await sansViolation(page);

  // La lever : il détient la permission, c'est permis.
  await page
    .getByRole("button", { name: "Retirer la permission « Consulter les collaborateurs »" })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Lever la restriction" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Restriction levée : « Consulter les collaborateurs » revient aux droits des rôles.",
  );

  // Revue des accès : l'export répond en CSV.
  await page.goto("/administration/revue");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Revue des accès");
  const reponse = await page.request.get("/api/administration/revue-acces");
  expect(reponse.status()).toBe(200);
  expect(reponse.headers()["content-type"]).toContain("text/csv");
  expect(await reponse.text()).toContain("courtier@groupe-z.test;Courtier;Claire;actif");

  // Rôles et modules : réservés au super-administrateur.
  await page.goto("/administration/roles");
  await expect(page).toHaveURL(/acces-refuse\?permission=role\.gerer/);
});

test("l'administrateur crée un compte à l'avance", async ({ page }) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await page.goto("/administration/utilisateurs");
  await page.getByRole("button", { name: "Nouveau collaborateur" }).click();
  const fenetre = page.getByRole("dialog");
  await fenetre.getByLabel("Prénom").fill("Rita");
  await fenetre.getByLabel("Nom", { exact: true }).fill("Recrue");
  await fenetre.getByLabel("E-mail", { exact: true }).fill("Rita.Recrue@groupe-z.test");
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  // ADM-11 : sans rôle, l'étape ne se valide pas.
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await expect(fenetre.getByRole("checkbox", { name: "Courtier", exact: true })).toBeVisible();
  await fenetre.getByRole("checkbox", { name: "Courtier", exact: true }).check();
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  // Activation : « Plus tard » est choisi par défaut.
  await expect(fenetre.getByLabel("Plus tard")).toBeChecked();
  await fenetre.getByRole("button", { name: "Créer le compte" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rita Recrue");
  await expect(page.getByRole("status")).toContainText("Compte créé");
  const { rows } = await bd.query<{ actif: boolean; roles: string }>(
    `SELECT u.actif, string_agg(r.code, ',') AS roles
       FROM utilisateur u JOIN utilisateur_role ur ON ur.utilisateur_id = u.id
       JOIN role r ON r.id = ur.role_id
      WHERE u.email = 'rita.recrue@groupe-z.test' GROUP BY u.actif`,
  );
  expect(rows).toEqual([{ actif: false, roles: "courtier" }]);
});

test("le super-administrateur crée un rôle et désactive un module", async ({ page }) => {
  await seConnecter(page, "superadmin@groupe-z.test");
  await attendreAccueil(page, "Sam");

  // Rôle copié du courtier, puis ajusté.
  await page.goto("/administration/roles");
  await sansViolation(page);
  await page.getByLabel("Libellé").fill("Assistant courtage");
  await page.getByLabel("Code").fill("assistant_courtage");
  await page.getByLabel("Copier les droits de").selectOption({ value: "courtier" });
  await page.getByRole("button", { name: "Créer le rôle" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Assistant courtage");
  await expect(page.getByLabel(/Consulter les fiches clients/)).toBeChecked();
  await page.getByLabel(/Créer et modifier les fiches clients/).uncheck();
  await page.locator("#perimetre-clients").selectOption({ value: "clients_attribues" });
  await page.getByRole("button", { name: "Enregistrer le rôle" }).click();
  await expect(page.getByRole("status")).toHaveText("Rôle enregistré.");
  await expect(page.getByLabel(/Créer et modifier les fiches clients/)).not.toBeChecked();
  await expect(page.locator("#perimetre-clients")).toHaveValue("clients_attribues");
  await sansViolation(page);

  // Module : la confirmation est exigée.
  await page.goto("/administration/modules");
  await sansViolation(page);
  const lignePipeline = page.getByRole("row", { name: /Pipeline/ });
  await lignePipeline.getByRole("checkbox").check();
  await lignePipeline.getByRole("button", { name: /Désactiver/ }).click();
  await expect(page.getByRole("status")).toHaveText("Module « Pipeline » désactivé.");

  // Claire n'a plus le pipeline : ni menu, ni page.
  await page.context().clearCookies();
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByRole("link", { name: "Pipeline" })).toHaveCount(0);
  await page.goto("/pipeline");
  await expect(page).toHaveURL(/acces-refuse/);

  // Réactivation.
  await page.context().clearCookies();
  await seConnecter(page, "superadmin@groupe-z.test");
  await page.goto("/administration/modules");
  const ligne = page.getByRole("row", { name: /Pipeline/ });
  await ligne.getByRole("checkbox").check();
  await ligne.getByRole("button", { name: /Activer/ }).click();
  await expect(page.getByRole("status")).toHaveText("Module « Pipeline » activé.");
});
