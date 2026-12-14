import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { attendreAccueil, seConnecter } from "./aide";

const bd = new Pool({ connectionString: process.env["DATABASE_URL_MIGRATION"], max: 1 });
test.afterAll(async () => {
  await bd.end();
});

async function compterRefus(email: string): Promise<number> {
  const r = await bd.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM journal_audit j JOIN utilisateur u ON u.id = j.utilisateur_id
     WHERE u.email = $1 AND j.action = 'acces_refuse'`,
    [email],
  );
  return Number(r.rows[0]?.n ?? 0);
}

/**
 * Recette phase 0 : « un utilisateur courtage ne peut pas lire une donnée
 * fiduciaire, même en appelant l'API directement », et chaque refus est
 * journalisé. Le journal est lu via l'API avec un compte direction.
 */
test.describe("cloisonnement par l'API", () => {
  test("une courtière lit le courtage mais reçoit 403 sur la fiduciaire", async ({ page }) => {
    await seConnecter(page, "courtier@groupe-z.test");
    await attendreAccueil(page, "Claire");

    const ok = await page.request.get("/api/entites/courtage/affectations");
    expect(ok.status()).toBe(200);
    expect((await ok.json()).entite).toBe("courtage");

    const refusAvant = await compterRefus("courtier@groupe-z.test");
    const refus = await page.request.get("/api/entites/fiduciaire/affectations");
    expect(refus.status()).toBe(403);
    expect(await refus.json()).toEqual({ erreur: "acces_refuse", raison: "entite_non_autorisee" });
    expect(await compterRefus("courtier@groupe-z.test")).toBe(refusAvant + 1);

    const inconnu = await page.request.get("/api/entites/banque/affectations");
    expect(inconnu.status()).toBe(404);
  });

  test("sans session, l'API répond 401", async ({ request }) => {
    const reponse = await request.get("/api/entites/courtage/affectations");
    expect(reponse.status()).toBe(401);
  });

  test("l'administrateur n'accède à aucune entité", async ({ page }) => {
    await seConnecter(page, "admin@groupe-z.test");
    await attendreAccueil(page, "Alex");
    for (const code of ["courtage", "fiduciaire", "informatique"]) {
      expect((await page.request.get(`/api/entites/${code}/affectations`)).status()).toBe(403);
    }
    const moi = await page.request.get("/api/moi");
    expect(moi.status()).toBe(200);
    expect((await moi.json()).roles).toEqual(["administrateur"]);
  });

  test("la direction accède aux trois entités", async ({ page }) => {
    await seConnecter(page, "direction@groupe-z.test");
    await attendreAccueil(page, "Dominique");
    for (const code of ["courtage", "fiduciaire", "informatique"]) {
      expect((await page.request.get(`/api/entites/${code}/affectations`)).status()).toBe(200);
    }
  });
});
