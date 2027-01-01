import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 3, étape 3 : un fiduciaire signale un événement sur une fiche et voit
 * les règles déclenchées ; la direction règle une règle ; un courtier n'ouvre
 * pas l'écran des règles.
 */

const bd = new Pool({ connectionString: process.env["DATABASE_URL_MIGRATION"], max: 1 });
test.afterAll(async () => {
  await bd.end();
});

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

/** Un client société actif, suivi par la fiduciaire, consentement intra-groupe signé. */
async function clientConsentant(): Promise<{ id: string; nom: string }> {
  const r = await bd.query<{ id: string; nom: string }>(
    `SELECT c.id, c.nom FROM client c
     JOIN client_entite ce ON ce.client_id = c.id AND ce.statut = 'actif'
     JOIN entite e ON e.id = ce.entite_id AND e.code = 'fiduciaire'
     JOIN consentement co ON co.client_id = c.id AND co.statut = 'signe'
     JOIN texte_consentement t ON t.id = co.texte_id AND t.code = 'partage_intra_groupe'
     WHERE c.statut = 'actif' AND c.type = 'societe' ORDER BY c.numero_groupe LIMIT 1`,
  );
  const ligne = r.rows[0];
  if (!ligne) throw new Error("Aucun client fictif consentant suivi par la fiduciaire");
  return ligne;
}

test("un fiduciaire signale une entrée de salarié : règles déclenchées visibles, opportunités chez le courtier", async ({
  page,
}) => {
  const client = await clientConsentant();
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.goto(`/clients/${client.id}?onglet=evenements`);
  await expect(page.getByRole("heading", { level: 2, name: "Événements" })).toBeVisible();
  await accessible(page);

  // Fenêtre guidée : le type d'abord, puis les champs de ce type.
  await page.getByRole("button", { name: "Signaler un événement" }).click();
  const fenetre = page.getByRole("dialog", { name: /Signaler un événement/ });
  await fenetre.getByLabel("Type d'événement", { exact: true }).selectOption("salarie_entree");
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await expect(fenetre.getByText("sera automatisé par la synchronisation Abacus")).toBeVisible();
  await fenetre.getByLabel("Nom du salarié").fill("Anna Exemple (e2e)");
  await fenetre.getByLabel("Date d'entrée").fill("2026-11-20");
  await fenetre.getByLabel("Effectif après l'entrée").fill("1");
  await accessible(page);
  await fenetre.getByRole("button", { name: "Signaler l'événement" }).click();
  await expect(page.getByRole("status")).toHaveText(/Événement enregistré : \d règles déclenchées/);
  const liste = page.getByRole("list", { name: "Événements du client" });
  await expect(liste).toContainText("Entrée de Anna Exemple (e2e) le 20.11.2026");
  await expect(liste).toContainText("Saisie manuelle par Fabien Fiduciaire");
  const regles = liste.getByRole("list", { name: "Règles évaluées" }).first();
  await expect(regles).toContainText("Premier salarié → LAA, LPP, perte de gain");
  await expect(regles).toContainText("Déclenchée");

  // Le courtier voit l'événement (règle déclenchée vers son entité) et la tâche d'annonce créée par la règle.
  const opportunites = await bd.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM opportunite WHERE client_id = $1 AND origine = 'regle' AND titre LIKE '%premier salarié'`,
    [client.id],
  );
  expect(Number(opportunites.rows[0]?.n)).toBe(3);
  const taches = await bd.query<{ titre: string; cree_par_id: string | null }>(
    `SELECT titre, cree_par_id FROM tache WHERE client_id = $1 AND declenchement_id IS NOT NULL`,
    [client.id],
  );
  expect(taches.rows.map((t) => t.titre)).toContain(
    "Annonce LPP et LAA : entrée de Anna Exemple (e2e), 20.11.2026",
  );
  expect(taches.rows.every((t) => t.cree_par_id === null)).toBe(true);
});

test("une saisie invalide est refusée avec le champ en cause", async ({ page }) => {
  const client = await clientConsentant();
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  // `type` dans l'adresse : la fenêtre s'ouvre avec ce type choisi.
  await page.goto(`/clients/${client.id}?onglet=evenements&type=actif_immobilise`);
  const fenetre = page.getByRole("dialog", { name: /Signaler un événement/ });
  await expect(fenetre.getByLabel("Type d'événement", { exact: true })).toHaveValue(
    "actif_immobilise",
  );
  await fenetre.getByRole("button", { name: "Continuer" }).click();
  await fenetre.getByLabel("Libellé de l'actif").fill("Machine (e2e)");
  await fenetre.getByLabel("Valeur (CHF)").fill("0");
  await fenetre.getByLabel("Date d'acquisition").fill("2026-11-01");
  await fenetre.getByRole("button", { name: "Signaler l'événement" }).click();
  // Refus du serveur : la fenêtre reste ouverte, avec le message et la saisie.
  await expect(fenetre.getByRole("alert")).toContainText("valeur");
  await expect(fenetre.getByLabel("Libellé de l'actif")).toHaveValue("Machine (e2e)");
});

test("la direction règle un seuil, désactive puis réactive une règle, exporte les déclenchements", async ({
  page,
}) => {
  await seConnecter(page, "direction@groupe-z.test");
  await attendreAccueil(page, "Dominique");
  await page.getByRole("link", { name: "Règles d'automatisation" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Règles d'automatisation");
  await expect(
    page.getByRole("row", { name: /Prime facturée → pièce comptable à valider/ }),
  ).toContainText("Active");
  await accessible(page);

  await page.getByRole("link", { name: "Nouvel actif immobilisé → assurance du bien" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Nouvel actif immobilisé");
  await accessible(page);
  await page.getByLabel("Valeur minimale de l'actif (CHF)").fill("7500");
  await page.getByRole("button", { name: "Enregistrer les paramètres" }).click();
  await expect(page.getByRole("status")).toHaveText("Paramètres enregistrés.");
  await expect(page.getByLabel("Valeur minimale de l'actif (CHF)")).toHaveValue("7500");
  await expect(page.getByText(/modifiée le .* par Dominique Direction/)).toBeVisible();

  // Au-delà du maximum du schéma (le navigateur bloque déjà les valeurs négatives).
  await page.getByLabel("Valeur minimale de l'actif (CHF)").fill("2000000000");
  await page.getByRole("button", { name: "Enregistrer les paramètres" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "seuilValeur" })).toBeVisible();

  // ADM-26 : la désactivation demande une confirmation qui en dit l'impact.
  await page.getByRole("button", { name: "Désactiver la règle" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Désactiver la règle ?" });
  await expect(confirmation).toContainText("30 derniers jours");
  await confirmation.getByRole("button", { name: "Désactiver la règle" }).click();
  await expect(page.getByRole("status")).toHaveText(/^Règle désactivée/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Inactive");
  await page.getByRole("button", { name: "Activer la règle" }).click();
  await expect(page.getByRole("status")).toHaveText(/^Règle activée/);
  await page.getByLabel("Valeur minimale de l'actif (CHF)").fill("5000");
  await page.getByRole("button", { name: "Enregistrer les paramètres" }).click();
  await expect(page.getByRole("status")).toHaveText("Paramètres enregistrés.");

  const csv = await page.request.get("/api/regles/actif_immobilise_assurance_bien/declenchements");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("Horodatage;Client;Numéro groupe");
});

test("un courtier n'ouvre pas l'écran des règles ; un administrateur y accède depuis l'administration", async ({
  page,
}) => {
  await seConnecter(page, "courtier@groupe-z.test");
  await attendreAccueil(page, "Claire");
  await expect(page.getByRole("link", { name: "Règles d'automatisation" })).toHaveCount(0);
  await page.goto("/administration/regles");
  await expect(page).toHaveURL(/\/acces-refuse\?permission=regle\.lire/);
  expect(
    (await page.request.get("/api/regles/premier_salarie_assurances/declenchements")).status(),
  ).toBe(403);
});
