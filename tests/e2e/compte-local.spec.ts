import { createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * FMS lot 0, étape 0.8 : compte local (GU-3, GU-6), de la création par
 * l'administrateur à la connexion avec code. Données et mot de passe fictifs.
 */

const DOSSIER = path.resolve(process.env["COURRIEL_DOSSIER"] ?? "./courriels-test");
const MOT_DE_PASSE = "Essai-Bout-En-Bout-Local-2026";

const sansViolation = async (page: Page) => {
  await page.mouse.move(0, 0);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);
};

/** Code TOTP courant (RFC 6238 : SHA-1, 6 chiffres, 30 s) d'une clé base32. */
function codeTotp(cleBase32: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of cleBase32.replace(/\s/g, "").toUpperCase()) {
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  }
  const octets: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    octets.push(parseInt(bits.slice(i, i + 8), 2));
  }
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac("sha1", Buffer.from(octets)).update(compteur).digest();
  const o = h[h.length - 1]! & 15;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}

async function lienRecu(email: string): Promise<string> {
  for (let essai = 0; essai < 20; essai += 1) {
    const fichiers = (await readdir(DOSSIER).catch(() => [])).sort().reverse();
    for (const f of fichiers) {
      const m = JSON.parse(await readFile(path.join(DOSSIER, f), "utf8"));
      const lien = m.a.includes(email) ? m.texte.match(/https?:\/\/\S+/)?.[0] : undefined;
      if (lien) {
        return new URL(lien).pathname + new URL(lien).search;
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Aucun courriel pour ${email}`);
}

test("un compte local s'active, configure la double authentification et se connecte", async ({
  page,
}) => {
  const email = `stagiaire.${Date.now()}@exemple.test`;

  // 1. L'administrateur crée le compte : adresse hors tenant, donc compte local.
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await page.goto("/administration/utilisateurs");
  await page.getByRole("button", { name: "Nouveau collaborateur" }).click();
  const fenetre = page.getByRole("dialog");
  await fenetre.getByLabel("Prénom").fill("Sara");
  await fenetre.getByLabel("Nom", { exact: true }).fill("Stagiaire");
  await fenetre.getByLabel("E-mail").fill(email);
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await fenetre.getByRole("checkbox", { name: "Fiduciaire", exact: true }).check();
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await fenetre.getByLabel("Activer maintenant").check();
  await fenetre.getByRole("button", { name: "Créer le compte" }).click();
  await expect(page.getByRole("status")).toContainText("une invitation valable 72 heures");
  await expect(page.locator("#connexion-locale")).toContainText("Invitation envoyée");
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/connexion$/);
  await sansViolation(page);

  // 2. Activation : choix du mot de passe.
  await page.goto(await lienRecu(email));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Activer votre compte");
  await sansViolation(page);
  await page.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await page.getByLabel("Confirmation").fill(MOT_DE_PASSE);
  await page.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  await expect(page.getByRole("status")).toHaveText(/Mot de passe enregistré/);

  // 3. Première connexion : double authentification obligatoire avant tout accès.
  const connexion = page.getByRole("form", { name: "Connexion par e-mail" });
  await connexion.getByLabel("E-mail").fill(email);
  await connexion.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await connexion.getByRole("button", { name: /e-mail et un mot de passe/ }).click();
  await expect(page).toHaveURL(/\/compte\/double-authentification$/);
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/compte\/double-authentification$/);
  await page.getByLabel("Votre mot de passe").fill(MOT_DE_PASSE);
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(
    page.getByRole("list", { name: "Codes de secours" }).getByRole("listitem"),
  ).toHaveCount(10);
  await expect(page.getByRole("img", { name: /QR code de configuration/ })).toBeVisible();
  await sansViolation(page);
  const cle = (await page.locator("code").textContent())!;
  await page.getByLabel("Code à six chiffres").fill(codeTotp(cle));
  await page.getByRole("button", { name: "Activer la double authentification" }).click();
  await expect(page.getByRole("status")).toHaveText("Double authentification activée.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sara");

  // 4. Connexion suivante : mot de passe puis code.
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await connexion.getByLabel("E-mail").fill(email);
  await connexion.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await connexion.getByRole("button", { name: /e-mail et un mot de passe/ }).click();
  await expect(page).toHaveURL(/\/connexion\/code$/);
  await sansViolation(page);
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Vérifier" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Code incorrect" })).toBeVisible();
  await page.getByLabel("Code").fill(codeTotp(cle));
  await page.getByRole("button", { name: "Vérifier" }).click();
  await attendreAccueil(page, "Sara");

  // 5. Mon compte : changement de mot de passe proposé au seul compte local.
  await page.getByRole("link", { name: "Sara Stagiaire" }).click();
  await expect(page.getByRole("button", { name: "Changer le mot de passe" })).toBeVisible();
  await sansViolation(page);
});

test("une adresse du groupe ne se connecte pas par mot de passe", async ({ page }) => {
  await page.goto("/connexion");
  const connexion = page.getByRole("form", { name: "Connexion par e-mail" });
  await connexion.getByLabel("E-mail").fill("courtier@groupe-z.test");
  await connexion.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await connexion.getByRole("button", { name: /e-mail et un mot de passe/ }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "se connecte avec Microsoft" }),
  ).toBeVisible();
});

test("un compte Microsoft voit sa méthode dans « Mon compte », sans mot de passe", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/compte");
  await expect(page.getByText(/se gèrent chez Microsoft/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Changer le mot de passe" })).toHaveCount(0);
});
