import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import { attendreAccueil, seConnecter } from "./aide";

/**
 * Phase 3, étape 6 : file de validation (saisie, modifier et valider,
 * rejeter), ordres externes consommés par l'API d'intégration (prise en
 * charge, échec qui ramène la pièce dans la file, confirmation), proposition
 * d'adresse Abacus depuis la fiche, écran des ordres pour l'administrateur,
 * cloisonnement (courtier refusé).
 */

const COURANT = process.env["INTEGRATION_SERVICE_TOKEN"] ?? "";
const bd = new Pool({ connectionString: process.env["DATABASE_URL_MIGRATION"], max: 1 });
test.afterAll(async () => {
  await bd.end();
});

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
      .violations,
  ).toEqual([]);

/** Un client société actif suivi par la fiduciaire. */
async function clientFiduciaire(): Promise<{ id: string; nom: string; numero: string }> {
  const r = await bd.query<{ id: string; nom: string; numero: string }>(
    `SELECT c.id, c.nom, c.numero_groupe AS numero FROM client c
     JOIN client_entite ce ON ce.client_id = c.id AND ce.statut = 'actif'
     JOIN entite e ON e.id = ce.entite_id AND e.code = 'fiduciaire'
     WHERE c.statut = 'actif' AND c.type = 'societe' ORDER BY c.numero_groupe LIMIT 1`,
  );
  const ligne = r.rows[0];
  if (!ligne) throw new Error("Aucun client fictif suivi par la fiduciaire");
  return ligne;
}

/**
 * Le test de l'API d'intégration épuise volontairement la limite par minute ;
 * si la fenêtre n'est pas encore passée, on attend le délai annoncé.
 */
async function attendreDebit(request: APIRequestContext, entetes: Record<string, string>) {
  for (let i = 0; i < 3; i++) {
    const r = await request.get("/api/integration/health", { headers: entetes });
    if (r.status() !== 429) return;
    const attente = Number(r.headers()["retry-after"] ?? 60);
    await new Promise((resolve) => setTimeout(resolve, (attente + 1) * 1000));
  }
}

function idElement(page: Page): string {
  const id = new URL(page.url()).searchParams.get("element");
  if (!id) throw new Error("Aucun élément dans l'URL");
  return id;
}

test("la fiduciaire saisit une pièce, la corrige et la valide ; Windmill échoue puis confirme ; un rejet ne crée aucun ordre", async ({
  page,
  request,
}) => {
  // L'attente de la fenêtre de débit (jusqu'à 61 s) dépasse le délai par défaut.
  test.setTimeout(120_000);
  const client = await clientFiduciaire();
  await seConnecter(page, "fiduciaire@groupe-z.test");
  await attendreAccueil(page, "Fabien");
  await page.getByRole("link", { name: "Validation" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("File de validation");
  await accessible(page);

  // Saisie manuelle d'une pièce comptable.
  await page.getByLabel("Type d'élément", { exact: true }).selectOption("piece_comptable");
  await page.getByRole("button", { name: "Choisir" }).click();
  const nouveau = page.getByRole("form", { name: "Nouvel élément" });
  await nouveau.getByLabel("N° groupe du client").fill(client.numero);
  await nouveau.getByLabel("Date de la pièce").fill("2026-12-01");
  await nouveau.getByLabel("Libellé").fill("Honoraires décembre (e2e)");
  await nouveau.getByLabel("Compte débit").fill("1100");
  await nouveau.getByLabel("Compte crédit").fill("3400");
  await nouveau.getByLabel("Montant (CHF)").fill("1200");
  await nouveau.getByLabel("Code TVA").selectOption("normal");
  await accessible(page);
  await nouveau.getByRole("button", { name: "Ajouter à la file" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Pièce comptable ajoutée à la file de validation.",
  );
  const elementId = idElement(page);
  const file = page.getByRole("list", { name: "File de validation" });
  await expect(file).toContainText("Honoraires décembre (e2e) · CHF 1'200.00 · 1100 / 3400");
  await expect(page.getByRole("heading", { level: 2, name: /^Pièce comptable — / })).toBeVisible();
  await accessible(page);

  // Modifier et valider : le diff est conservé, l'ordre est en attente.
  const traiter = page.getByRole("form", { name: "Traiter l'élément" });
  await traiter.getByLabel("Montant (CHF)").fill("1300");
  await traiter.getByRole("button", { name: "Modifier et valider" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Élément corrigé (1 champ) et validé : ordre Abacus en attente.",
  );
  const diff = page.getByRole("table", { name: "Champs corrigés" });
  await expect(diff).toContainText("Montant (CHF)");
  await expect(diff).toContainText("1300");
  await expect(page.getByText("Ordre Abacus :")).toContainText("En attente");
  // Plus dans la file « à traiter » (la liste peut être vide ou absente).
  await expect(file.getByText("Honoraires décembre (e2e)")).toHaveCount(0);

  // Windmill lit l'ordre en attente, le prend en charge, puis échoue.
  const entetes = { Authorization: `Bearer ${COURANT}` };
  await attendreDebit(request, entetes);
  const lecture = await request.get("/api/integration/ordres?statut=en_attente", {
    headers: entetes,
  });
  expect(lecture.status()).toBe(200);
  const { ordres } = (await lecture.json()) as {
    ordres: {
      id: string;
      chargeUtile: { donnees: { montant: number } };
      elements: { id: string }[];
    }[];
  };
  const ordre = ordres.find((o) => o.elements.some((e) => e.id === elementId));
  expect(ordre).toBeDefined();
  expect(ordre?.chargeUtile.donnees.montant).toBe(1300);
  expect((await request.patch(`/api/integration/ordres/${ordre?.id}`)).status()).toBe(401);
  const prise = await request.patch(`/api/integration/ordres/${ordre?.id}`, {
    headers: entetes,
    data: { statut: "pris_en_charge", windmillJobId: "job-e2e-1" },
  });
  expect(await prise.json()).toMatchObject({ statut: "pris_en_charge", tentatives: 1 });
  const echec = await request.patch(`/api/integration/ordres/${ordre?.id}`, {
    headers: entetes,
    data: { statut: "echec", message: "Compte 1100 inconnu dans le mandant (e2e)" },
  });
  expect(echec.status()).toBe(200);
  expect(
    (
      await request.patch(`/api/integration/ordres/${ordre?.id}`, {
        headers: entetes,
        data: { statut: "confirme", identifiant: "x" },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.patch(`/api/integration/ordres/${ordre?.id}`, {
        headers: entetes,
        data: { statut: "confirme" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.patch("/api/integration/ordres/0193a000-0000-7000-8000-000000000001", {
        headers: entetes,
        data: { statut: "pris_en_charge" },
      })
    ).status(),
  ).toBe(404);

  // La pièce est revenue dans la file avec le message d'Abacus ; revalidée telle quelle, puis confirmée.
  await page.goto("/validation");
  await expect(file).toContainText("Honoraires décembre (e2e) · CHF 1'300.00");
  await expect(file).toContainText("Compte 1100 inconnu dans le mandant (e2e)");
  await page.goto(`/validation?element=${elementId}`);
  await expect(page.getByRole("alert").filter({ hasText: "Abacus" })).toContainText(
    "L'écriture dans Abacus a échoué",
  );
  await accessible(page);
  await page
    .getByRole("form", { name: "Traiter l'élément" })
    .getByRole("button", { name: "Valider", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText("Élément validé : ordre Abacus en attente.");
  const relecture = (await (
    await request.get("/api/integration/ordres?statut=en_attente", { headers: entetes })
  ).json()) as { ordres: { id: string; elements: { id: string }[] }[] };
  const second = relecture.ordres.find((o) => o.elements.some((e) => e.id === elementId));
  expect(second?.id).not.toBe(ordre?.id);
  const confirme = await request.patch(`/api/integration/ordres/${second?.id}`, {
    headers: entetes,
    data: { statut: "confirme", identifiant: "P-E2E-0001" },
  });
  expect(await confirme.json()).toMatchObject({ statut: "confirme", tentatives: 1 });
  await page.reload();
  await expect(page.getByText("Ordre Abacus :")).toContainText("Confirmé");
  await expect(page.getByText("Ordre Abacus :")).toContainText("n° Abacus P-E2E-0001");

  // Rejet : motif obligatoire, aucun ordre.
  await page.goto("/validation?nouveau=valeur_salaire");
  const salaire = page.getByRole("form", { name: "Nouvel élément" });
  await salaire.getByLabel("N° groupe du client").fill(client.numero);
  await salaire.getByLabel("Matricule").fill("42");
  await salaire.getByLabel("Genre de salaire").fill("1000");
  await salaire.getByLabel("Montant (CHF)").fill("500");
  await salaire.getByLabel("Période (AAAA-MM)").fill("2026-11");
  await salaire.getByRole("button", { name: "Ajouter à la file" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Valeur de salaire ajoutée à la file de validation.",
  );
  const rejetId = idElement(page);
  await page.getByRole("button", { name: "Rejeter" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "motif" })).toHaveText(
    "Indiquez le motif du rejet",
  );
  await page.getByLabel("Motif du rejet").fill("Indemnité déjà saisie (e2e)");
  await page.getByRole("button", { name: "Rejeter" }).click();
  await expect(page.getByRole("status")).toHaveText("Élément rejeté : aucun ordre n'est créé.");
  await expect(page.getByText(/Rejeté par Fabien Fiduciaire/)).toContainText(
    "motif : Indemnité déjà saisie (e2e)",
  );
  const ordresRejet = await bd.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM ordre_externe o JOIN element_validation e ON e.ordre_externe_id = o.id WHERE e.id = $1`,
    [rejetId],
  );
  expect(Number(ordresRejet.rows[0]?.n)).toBe(0);

  // Depuis la fiche : proposer l'adresse Abacus, une fois seulement.
  await page.goto(`/clients/${client.id}`);
  await expect(page.getByRole("list", { name: "Écritures Abacus du client" })).toContainText(
    "Pièce comptable",
  );
  await page.getByRole("button", { name: "Créer l'adresse dans Abacus" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Adresse Abacus proposée : à valider dans la file de validation.",
  );
  await page.getByRole("button", { name: "Créer l'adresse dans Abacus" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Abacus" })).toHaveText(
    "Une proposition « Adresse Abacus » attend déjà dans la file de validation.",
  );
  await accessible(page);
});

test("l'administrateur consulte les ordres externes ; un courtier n'ouvre pas la file", async ({
  page,
  browser,
}) => {
  await seConnecter(page, "admin@groupe-z.test");
  await attendreAccueil(page, "Alex");
  await page.getByRole("link", { name: "Administration" }).click();
  await page.getByRole("link", { name: /Ordres externes/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ordres externes");
  const tableau = page.getByRole("table", { name: "Ordres externes" });
  await expect(tableau).toContainText("Fabien Fiduciaire");
  await expect(tableau).toContainText("Confirmé");
  await expect(tableau).toContainText("n° P-E2E-0001");
  await expect(tableau).toContainText("Compte 1100 inconnu dans le mandant (e2e)");
  await accessible(page);
  await page.getByLabel("Statut").selectOption("echec");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(tableau).not.toContainText("Confirmé");
  await expect(tableau).toContainText("Échec");

  const contexte = await browser.newContext();
  const courtier = await contexte.newPage();
  await seConnecter(courtier, "courtier@groupe-z.test");
  await attendreAccueil(courtier, "Claire");
  await courtier.goto("/validation");
  await expect(courtier).toHaveURL(/\/acces-refuse\?permission=validation\.traiter/);
  await courtier.goto("/validation/ordres");
  await expect(courtier).toHaveURL(/\/acces-refuse\?permission=sync\.lire/);
  await contexte.close();
});
