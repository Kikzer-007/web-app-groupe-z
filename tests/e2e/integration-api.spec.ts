import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { seConnecter } from "./aide";

/**
 * API interne pour Windmill : jeton de service, rotation, refus journalisés,
 * limitation de débit. Les valeurs viennent de .env.test.
 */
const COURANT = process.env["INTEGRATION_SERVICE_TOKEN"] ?? "";
const PRECEDENT = process.env["INTEGRATION_SERVICE_TOKEN_PRECEDENT"] ?? "";
const LIMITE = Number(process.env["INTEGRATION_LIMITE_PAR_MINUTE"] ?? 30);

const bd = new Pool({ connectionString: process.env["DATABASE_URL_MIGRATION"], max: 1 });
test.afterAll(async () => {
  await bd.end();
});

async function compterRefusService(raison: string): Promise<number> {
  const r = await bd.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM journal_audit
     WHERE acteur_type = 'service' AND acteur_libelle = 'windmill'
       AND action = 'acces_refuse' AND apres->>'raison' = $1`,
    [raison],
  );
  return Number(r.rows[0]?.n ?? 0);
}

async function compterRefusCron(raison: string): Promise<number> {
  const r = await bd.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM journal_audit
     WHERE acteur_type = 'systeme' AND acteur_libelle = 'moteur-regles'
       AND action = 'acces_refuse' AND apres->>'raison' = $1`,
    [raison],
  );
  return Number(r.rows[0]?.n ?? 0);
}

test.describe("API d'intégration Windmill", () => {
  test("sans jeton : 401 journalisé, WWW-Authenticate et en-têtes RateLimit", async ({
    request,
  }) => {
    const avant = await compterRefusService("jeton_absent");
    const r = await request.get("/api/integration/health");
    expect(r.status()).toBe(401);
    expect(await r.json()).toEqual({ erreur: "jeton_absent" });
    expect(r.headers()["www-authenticate"]).toContain("Bearer");
    expect(r.headers()["ratelimit-limit"]).toBe(String(LIMITE));
    expect(await compterRefusService("jeton_absent")).toBe(avant + 1);
  });

  test("jeton faux : 401 journalisé", async ({ request }) => {
    const avant = await compterRefusService("jeton_invalide");
    const r = await request.get("/api/integration/health", {
      headers: { Authorization: `Bearer ${"x".repeat(40)}` },
    });
    expect(r.status()).toBe(401);
    expect(await r.json()).toEqual({ erreur: "jeton_invalide" });
    expect(await compterRefusService("jeton_invalide")).toBe(avant + 1);
  });

  test("une session de collaborateur ne vaut pas un jeton de service", async ({ page }) => {
    await seConnecter(page, "direction@groupe-z.test");
    const r = await page.request.get("/api/integration/health");
    expect(r.status()).toBe(401);
  });

  test("jeton courant : état de santé complet", async ({ request }) => {
    const r = await request.get("/api/integration/health", {
      headers: { Authorization: `Bearer ${COURANT}` },
    });
    expect(r.status()).toBe(200);
    const corps = await r.json();
    expect(corps).toMatchObject({
      statut: "ok",
      base: "ok",
      jeton: "courant",
      environnement: "test",
    });
    expect(typeof corps.version).toBe("string");
    expect(new Date(corps.horodatage).toISOString()).toBe(corps.horodatage);
    expect(r.headers()["cache-control"]).toBe("no-store");
  });

  test("jeton précédent : accepté pendant la rotation, signalé", async ({ request }) => {
    const r = await request.get("/api/integration/health", {
      headers: { Authorization: `Bearer ${PRECEDENT}` },
    });
    expect(r.status()).toBe(200);
    expect((await r.json()).jeton).toBe("precedent");
  });

  test("événements : dépôt idempotent, traitement immédiat par le moteur, client inconnu signalé", async ({
    request,
  }) => {
    // Un client société actif du jeu fictif, avec consentement intra-groupe signé.
    const client = await bd.query<{ numero: string }>(
      `SELECT c.numero_groupe AS numero FROM client c
       JOIN consentement co ON co.client_id = c.id AND co.statut = 'signe'
       JOIN texte_consentement t ON t.id = co.texte_id AND t.code = 'partage_intra_groupe'
       WHERE c.statut = 'actif' AND c.type = 'societe' ORDER BY c.numero_groupe LIMIT 1`,
    );
    const numero = client.rows[0]?.numero;
    expect(numero).toMatch(/^Z-\d{6}$/);
    const cle = `e2e:${Date.now()}`;
    const corps = {
      type: "sinistre_annonce",
      client: { numeroGroupe: numero },
      source: "brokinsoft",
      cleExterne: cle,
      donnees: { dateSinistre: "02.11.2026", montantAnnonce: 75000, branche: "Incendie" },
      survenuLe: "2026-11-02",
    };
    const entetes = { Authorization: `Bearer ${COURANT}` };
    const premier = await request.post("/api/integration/evenements", {
      headers: entetes,
      data: corps,
    });
    expect(premier.status()).toBe(200);
    const bilan = await premier.json();
    expect(bilan).toMatchObject({ recus: 1, crees: 1, doublons: 0, clientsInconnus: 0 });
    expect(bilan.resultats[0]).toMatchObject({
      cleExterne: cle,
      statut: "cree",
      bilan: {
        statut: "traite",
        declenchements: [{ regle: "sinistre_important_alerte_fiduciaire" }],
      },
    });
    const second = await request.post("/api/integration/evenements", {
      headers: entetes,
      data: [corps],
    });
    expect(second.status()).toBe(200);
    expect(await second.json()).toMatchObject({ recus: 1, crees: 0, doublons: 1 });

    const inconnu = await request.post("/api/integration/evenements", {
      headers: entetes,
      data: {
        ...corps,
        cleExterne: `${cle}-2`,
        client: { systeme: "abacus", identifiant: "inexistant" },
      },
    });
    expect(inconnu.status()).toBe(404);
    const invalide = await request.post("/api/integration/evenements", {
      headers: entetes,
      data: { ...corps, donnees: { montantAnnonce: "beaucoup" } },
    });
    expect(invalide.status()).toBe(400);
    expect((await invalide.json()).erreur).toBe("donnees_invalides");
    expect((await request.post("/api/integration/evenements", { data: corps })).status()).toBe(401);
  });

  test("reprise des événements : par Windmill avec le jeton, par le cron Vercel avec CRON_SECRET", async ({
    request,
  }) => {
    const windmill = await request.post("/api/integration/regles/executer", {
      headers: { Authorization: `Bearer ${COURANT}` },
      data: { limite: 5 },
    });
    expect(windmill.status()).toBe(200);
    expect(await windmill.json()).toMatchObject({
      evenements: expect.any(Number),
      traites: expect.any(Number),
      erreurs: expect.any(Number),
    });

    const avant = await compterRefusCron("jeton_absent");
    const sans = await request.get("/api/cron/regles");
    expect(sans.status()).toBe(401);
    expect(await compterRefusCron("jeton_absent")).toBe(avant + 1);
    expect(
      (
        await request.get("/api/cron/regles", { headers: { Authorization: `Bearer ${COURANT}` } })
      ).status(),
    ).toBe(401);
    const cron = await request.get("/api/cron/regles", {
      headers: { Authorization: `Bearer ${process.env["CRON_SECRET"] ?? ""}` },
    });
    expect(cron.status()).toBe(200);
    expect(cron.headers()["cache-control"]).toBe("no-store");
    expect(await cron.json()).toMatchObject({ evenements: expect.any(Number) });
    // Après une reprise complète, plus aucun événement « a_traiter » n'attend.
    const restants = await bd.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM evenement_metier WHERE statut_traitement = 'a_traiter'",
    );
    expect(Number(restants.rows[0]?.n)).toBe(0);
  });

  test("au-delà de la limite par minute : 429 avec Retry-After, journalisé", async ({
    request,
  }) => {
    const avant = await compterRefusService("debit_depasse");
    // Les tests précédents ont déjà consommé quelques requêtes depuis la même IP.
    let dernier = 200;
    for (let i = 0; i < LIMITE + 2 && dernier !== 429; i++) {
      const r = await request.get("/api/integration/health", {
        headers: { Authorization: `Bearer ${COURANT}` },
      });
      dernier = r.status();
      if (dernier === 429) {
        expect(await r.json()).toEqual({ erreur: "debit_depasse" });
        expect(Number(r.headers()["retry-after"])).toBeGreaterThan(0);
        expect(r.headers()["ratelimit-remaining"]).toBe("0");
      }
    }
    expect(dernier).toBe(429);
    expect(await compterRefusService("debit_depasse")).toBe(avant + 1);
  });
});
