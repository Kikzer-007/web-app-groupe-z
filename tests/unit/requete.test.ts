import { describe, expect, it } from "vitest";
import { contexteDepuisEntetes, ENTETE_REQUETE_ID } from "@/lib/requete/contexte";

describe("contexteDepuisEntetes", () => {
  it("prend la première IP de x-forwarded-for et l'identifiant de requête", () => {
    const h = new Headers({
      "x-forwarded-for": "203.0.113.7, 10.0.0.2",
      "user-agent": "Mozilla/5.0",
      [ENTETE_REQUETE_ID]: "req_0123456789abcdef",
    });
    expect(contexteDepuisEntetes(h)).toEqual({
      ip: "203.0.113.7",
      userAgent: "Mozilla/5.0",
      requeteId: "req_0123456789abcdef",
    });
  });

  it("retombe sur x-real-ip et ignore un identifiant de requête mal formé", () => {
    const h = new Headers({ "x-real-ip": "198.51.100.4", [ENTETE_REQUETE_ID]: "<script>" });
    const ctx = contexteDepuisEntetes(h);
    expect(ctx.ip).toBe("198.51.100.4");
    expect(ctx.requeteId).toBeUndefined();
    expect(ctx.userAgent).toBeUndefined();
  });

  it("tronque un user agent démesuré", () => {
    const h = new Headers({ "user-agent": "a".repeat(5000) });
    expect(contexteDepuisEntetes(h).userAgent).toHaveLength(512);
  });
});
