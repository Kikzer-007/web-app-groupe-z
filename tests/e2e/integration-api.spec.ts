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
