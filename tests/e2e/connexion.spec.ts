import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { attendreAccueil, seConnecter } from "./aide";

const bd = new Pool({ connectionString: process.env["DATABASE_URL_MIGRATION"], max: 1 });
test.afterAll(async () => {
  await bd.end();
});

test.describe("connexion SSO", () => {
  test("une courtière se connecte avec MFA et arrive sur l'accueil", async ({ page }) => {
    await seConnecter(page, "courtier@groupe-z.test");
    await attendreAccueil(page, "Claire");
  });

  test("une connexion sans MFA est refusée avec un message en français", async ({ page }) => {
    await seConnecter(page, "fiduciaire@groupe-z.test", { mfa: false });
    await expect(page).toHaveURL(/\/connexion\/erreur\?error=mfa_requise/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Connexion impossible");
    await expect(page.getByText("authentification à deux facteurs")).toBeVisible();
    await page.getByRole("link", { name: "Retour à la connexion" }).click();
    await expect(page).toHaveURL(/\/connexion$/);
  });

  test("un collaborateur inconnu arrive sur la page d'attente d'activation", async ({ page }) => {
    await seConnecter(page, "nouveau@groupe-z.test");
    await expect(page).toHaveURL(/\/compte-en-attente$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("attente d'activation");
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page).toHaveURL(/\/connexion$/);
  });

  test("une fiche supprimée est recréée inactive à la connexion suivante", async ({ page }) => {
    await seConnecter(page, "nouveau@groupe-z.test");
    await expect(page).toHaveURL(/\/compte-en-attente$/);
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    // Un administrateur supprime la fiche métier ; le compte Entra, lui, existe toujours.
    await bd.query("DELETE FROM utilisateur WHERE email = 'nouveau@groupe-z.test'");

    await seConnecter(page, "nouveau@groupe-z.test");
    await expect(page).toHaveURL(/\/compte-en-attente$/);
    const fiche = await bd.query<{ actif: boolean; roles: number }>(
      `SELECT u.actif, (SELECT count(*)::int FROM utilisateur_role ur WHERE ur.utilisateur_id = u.id) AS roles
       FROM utilisateur u WHERE u.email = 'nouveau@groupe-z.test'`,
    );
    expect(fiche.rows).toEqual([{ actif: false, roles: 0 }]);
  });

  test("sans session, l'accueil renvoie vers la connexion", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/connexion$/);
  });

  test("une page protégée reste inaccessible après déconnexion", async ({ page }) => {
    await seConnecter(page, "direction@groupe-z.test");
    await attendreAccueil(page, "Dominique");
    await page.goto("/compte-en-attente");
    await expect(page).toHaveURL(/\/$/);
  });
});
