import { afterEach, describe, expect, it, vi } from "vitest";
import { courrielJournal } from "@/lib/courriel/journal";
import { creerCourrielGraph } from "@/lib/courriel/microsoft-graph";
import { destinataires } from "@/lib/courriel/types";

describe("courriel : journal", () => {
  it("n'envoie rien, journalise destinataires et sujet sans le corps", async () => {
    const lignes: string[] = [];
    const c = courrielJournal((l) => lignes.push(l));
    const r = await c.envoyer({
      a: ["a@groupe-z.test", " b@groupe-z.test "],
      sujet: "Test",
      texte: "Contenu confidentiel",
    });
    expect(r.fournisseur).toBe("journal");
    expect(r.identifiant).toMatch(/^[0-9a-f-]{36}$/);
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toContain("a@groupe-z.test, b@groupe-z.test");
    expect(lignes[0]).toContain("sujet : Test");
    expect(lignes[0]).not.toContain("Contenu confidentiel");
  });

  it("normalise les destinataires", () => {
    expect(destinataires("x@y.test")).toEqual(["x@y.test"]);
    expect(destinataires([" x@y.test ", ""])).toEqual(["x@y.test"]);
  });
});

describe("courriel : Microsoft Graph", () => {
  afterEach(() => vi.restoreAllMocks());

  const config = {
    tenantId: "tenant",
    clientId: "client",
    clientSecret: "secret",
    expediteur: "notifications@groupe-z.test",
  };

  it("refuse une configuration incomplète", () => {
    expect(() => creerCourrielGraph({ ...config, clientSecret: "" })).toThrow(/clientSecret/);
  });

  it("obtient un jeton client_credentials puis appelle sendMail, en réutilisant le jeton", async () => {
    const appels: { url: string; init: RequestInit }[] = [];
    const faux = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      appels.push({ url: String(url), init: init ?? {} });
      if (String(url).endsWith("/token")) {
        return new Response(JSON.stringify({ access_token: "jeton-1", expires_in: 3600 }), {
          status: 200,
        });
      }
      return new Response(null, { status: 202, headers: { "request-id": "req-42" } });
    });
    const c = creerCourrielGraph({ ...config, fetch: faux as unknown as typeof fetch });
    const r = await c.envoyer({ a: "client@exemple.test", sujet: "Bonjour", texte: "Texte" });
    expect(r).toEqual({ fournisseur: "microsoft-graph", identifiant: "req-42" });
    expect(appels[0]?.url).toBe("https://login.microsoftonline.com/tenant/oauth2/v2.0/token");
    expect(String(appels[0]?.init.body)).toContain("grant_type=client_credentials");
    expect(appels[1]?.url).toBe(
      "https://graph.microsoft.com/v1.0/users/notifications%40groupe-z.test/sendMail",
    );
    const entetes = appels[1]?.init.headers as Record<string, string>;
    expect(entetes["Authorization"]).toBe("Bearer jeton-1");
    const corps = JSON.parse(String(appels[1]?.init.body)) as {
      message: { subject: string; body: { contentType: string }; toRecipients: unknown[] };
    };
    expect(corps.message.subject).toBe("Bonjour");
    expect(corps.message.body.contentType).toBe("Text");
    expect(corps.message.toRecipients).toHaveLength(1);

    await c.envoyer({ a: "client@exemple.test", sujet: "Encore", texte: "T", html: "<p>T</p>" });
    // Un seul appel de jeton pour deux envois.
    expect(appels.filter((a) => a.url.endsWith("/token"))).toHaveLength(1);
    const second = JSON.parse(String(appels[2]?.init.body)) as {
      message: { body: { contentType: string } };
    };
    expect(second.message.body.contentType).toBe("HTML");
  });

  it("signale un jeton refusé ou un envoi refusé", async () => {
    const refusJeton = vi.fn(async () => new Response("non", { status: 401 }));
    await expect(
      creerCourrielGraph({ ...config, fetch: refusJeton as unknown as typeof fetch }).envoyer({
        a: "x@y.test",
        sujet: "s",
        texte: "t",
      }),
    ).rejects.toThrow(/jeton refusé \(401\)/);

    const refusEnvoi = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith("/token")
        ? new Response(JSON.stringify({ access_token: "j" }), { status: 200 })
        : new Response("non", { status: 403 }),
    );
    await expect(
      creerCourrielGraph({ ...config, fetch: refusEnvoi as unknown as typeof fetch }).envoyer({
        a: "x@y.test",
        sujet: "s",
        texte: "t",
      }),
    ).rejects.toThrow(/envoi refusé \(403\)/);
  });
});
