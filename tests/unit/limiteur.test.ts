import { describe, expect, it } from "vitest";
import { Limiteur, entetesLimite } from "@/lib/securite/limiteur";

describe("Limiteur", () => {
  it("autorise max requêtes par fenêtre puis refuse avec un délai d'attente", () => {
    const l = new Limiteur({ max: 3, fenetreMs: 60_000 });
    const t0 = 1_000_000;
    expect(l.consommer("ip-a", t0)).toMatchObject({ autorise: true, restant: 2 });
    expect(l.consommer("ip-a", t0 + 1_000)).toMatchObject({ autorise: true, restant: 1 });
    expect(l.consommer("ip-a", t0 + 2_000)).toMatchObject({ autorise: true, restant: 0 });
    const refus = l.consommer("ip-a", t0 + 3_000);
    expect(refus.autorise).toBe(false);
    expect(refus.attenteS).toBe(57);
    expect(refus.reinitialisation).toBe(t0 + 60_000);
  });

  it("isole les clés et rouvre la fenêtre après expiration", () => {
    const l = new Limiteur({ max: 1, fenetreMs: 1_000 });
    expect(l.consommer("a", 0).autorise).toBe(true);
    expect(l.consommer("b", 0).autorise).toBe(true);
    expect(l.consommer("a", 500).autorise).toBe(false);
    expect(l.consommer("a", 1_000).autorise).toBe(true);
  });

  it("purge les compteurs expirés pour borner la mémoire", () => {
    const l = new Limiteur({ max: 5, fenetreMs: 1_000 });
    for (let i = 0; i < 100; i++) l.consommer(`ip-${i}`, 0);
    expect(l.taille).toBe(100);
    l.consommer("nouvelle", 2_000);
    expect(l.taille).toBe(1);
  });

  it("produit les en-têtes RateLimit et Retry-After", () => {
    const regles = { max: 2, fenetreMs: 60_000 };
    const l = new Limiteur(regles);
    const maintenant = Date.now();
    l.consommer("x", maintenant);
    l.consommer("x", maintenant);
    const refus = l.consommer("x", maintenant);
    const entetes = entetesLimite(refus, regles);
    expect(entetes["RateLimit-Limit"]).toBe("2");
    expect(entetes["RateLimit-Remaining"]).toBe("0");
    expect(entetes["Retry-After"]).toBe("60");
    const ok = entetesLimite(l.consommer("y", maintenant), regles);
    expect(ok["Retry-After"]).toBeUndefined();
  });
});
