import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fabriquerIde } from "../../src/lib/clients/ide";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Recette phase 1 : « ouvrir un client prend moins de 3 minutes et détecte un
 * doublon volontaire ». Le chronomètre humain est dans docs/recette/phase-1.md ;
 * ici on vérifie le parcours complet, le blocage par IDE et le motif exigé.
 */

const marque = Date.now().toString().slice(-8);
const ide = fabriquerIde(marque) ?? "CHE-123.456.788";
const email = `menuiserie-${marque}@ouverture-e2e.test`;

async function remplirSociete(
  page: Page,
  raisonSociale: string,
  options: { ide?: string; email?: string },
) {
  await page.getByRole("radio", { name: /Société/ }).check();
  await page.getByLabel("Raison sociale", { exact: false }).fill(raisonSociale);
  if (options.ide) await page.getByLabel("Numéro IDE", { exact: false }).fill(options.ide);
  if (options.email) await page.getByLabel("E-mail", { exact: true }).fill(options.email);
  await page.getByLabel("Localité", { exact: true }).fill("Vevey");
  await page.getByLabel("NPA", { exact: true }).fill("1800");
}

test("un courtier ouvre un client en quelques étapes, puis le doublon est détecté", async ({
  page,
}) => {
  const debut = Date.now();
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await page.goto("/clients");
  await page.getByRole("link", { name: "Ouvrir un client" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ouverture d'un client");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

  const raisonSociale = `Menuiserie E2E ${marque} Sàrl`;
  await remplirSociete(page, raisonSociale, { ide, email });
  // Le courtage est précoché (entité du courtier) ; on ajoute un service et la fiduciaire.
  await expect(page.getByRole("checkbox", { name: /^Courtage/ })).toBeChecked();
  await page.getByRole("checkbox", { name: "Assurances de choses" }).check();
  await page.getByRole("checkbox", { name: /^Fiduciaire/ }).check();
  await page.getByRole("checkbox", { name: "Comptabilité" }).check();
  await page.getByRole("checkbox", { name: /Le client a été informé/ }).check();
  await page.getByRole("button", { name: "Ouvrir le client" }).click();

  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\?ouvert=1$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(raisonSociale);
  await expect(page.getByRole("status")).toContainText(/Client ouvert sous le numéro Z-\d{6}/);
  await expect(page.getByRole("list", { name: "Entités du client" })).toContainText("Courtage");
  await expect(page.getByRole("list", { name: "Entités du client" })).toContainText("Fiduciaire");
  expect(Date.now() - debut).toBeLessThan(3 * 60 * 1000);

  // Doublon volontaire : même IDE → encart bloquant, création impossible.
  await page.goto("/clients/nouveau");
  await remplirSociete(page, "Autre Nom SA", { ide });
  const encart = page.getByRole("region", { name: "Fiches semblables" });
  await expect(encart).toContainText("Cette fiche existe déjà");
  await expect(encart).toContainText(raisonSociale);
  await expect(encart).toContainText("même numéro IDE");
  await expect(page.getByRole("button", { name: "Ouvrir le client" })).toBeDisabled();
  await expect(encart.getByRole("link", { name: "Ouvrir cette fiche" })).toBeVisible();

  // Même e-mail, IDE différent : avertissement, motif exigé.
  await page.goto("/clients/nouveau");
  await remplirSociete(page, "Autre Nom SA", { email });
  await expect(encart).toContainText("Fiches semblables");
  await expect(encart).toContainText("même adresse e-mail");
  await expect(page.getByRole("button", { name: "Ouvrir le client" })).toBeEnabled();
  await page.getByRole("checkbox", { name: /Le client a été informé/ }).check();
  await page.getByLabel(/Motif de la création/).fill("Société sœur, même secrétariat");
  await page.getByRole("button", { name: "Ouvrir le client" }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\?ouvert=1$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Autre Nom SA");
});

test("la validation serveur signale les champs manquants sans perdre la saisie", async ({
  page,
}) => {
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto("/clients/nouveau");
  await page.getByRole("radio", { name: "Personne physique" }).check();
  await page.getByLabel("Prénom", { exact: false }).fill("Jérôme");
  // Nom manquant, consentement non coché : le navigateur bloque d'abord (required) ; on contourne pour tester le serveur.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("[required]")) el.removeAttribute("required");
  });
  await page.getByRole("checkbox", { name: /^Fiduciaire/ }).uncheck();
  await page.getByRole("button", { name: "Ouvrir le client" }).click();
  await expect(page.getByRole("alert").first()).toContainText("Corrigez les champs signalés.");
  await expect(page.getByText("Nom obligatoire")).toBeVisible();
  await expect(page.getByText("Choisissez au moins une entité")).toBeVisible();
  await expect(
    page.getByText(/consentement au traitement des données doit être recueilli/),
  ).toBeVisible();
  await expect(page.getByLabel("Prénom", { exact: false })).toHaveValue("Jérôme");
});
