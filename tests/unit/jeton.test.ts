import { describe, expect, it } from "vitest";
import { extraireJeton, jetonsEgaux, verifierJetonService } from "@/lib/integration/jeton";

const COURANT = "jeton-courant-0123456789abcdefghijklmnopqrstuvwxyz";
const PRECEDENT = "jeton-precedent-0123456789abcdefghijklmnopqrstuvwxyz";

describe("extraireJeton", () => {
  it("accepte Bearer et ignore la casse des espaces", () => {
    expect(extraireJeton(`Bearer ${COURANT}`)).toBe(COURANT);
    expect(extraireJeton(`  Bearer    ${COURANT}  `)).toBe(COURANT);
  });
  it("refuse les autres schémas, les jetons courts et les caractères interdits", () => {
    expect(extraireJeton(`Basic ${COURANT}`)).toBeNull();
    expect(extraireJeton("Bearer court")).toBeNull();
    expect(extraireJeton("Bearer jeton avec espace 0123456789")).toBeNull();
    expect(extraireJeton(null)).toBeNull();
  });
});

describe("jetonsEgaux", () => {
  it("compare des chaînes de tailles différentes sans lever d'erreur", () => {
    expect(jetonsEgaux("a", "ab")).toBe(false);
    expect(jetonsEgaux(COURANT, COURANT)).toBe(true);
  });
});

describe("verifierJetonService", () => {
  it("répond service_desactive quand aucun jeton n'est configuré, quel que soit l'en-tête", () => {
    expect(verifierJetonService(`Bearer ${COURANT}`, {})).toEqual({
      ok: false,
      raison: "service_desactive",
    });
    expect(verifierJetonService(null, { precedent: PRECEDENT })).toEqual({
      ok: false,
      raison: "service_desactive",
    });
  });
  it("distingue jeton absent, mal formé et invalide", () => {
    const jetons = { courant: COURANT };
    expect(verifierJetonService(null, jetons)).toEqual({ ok: false, raison: "jeton_absent" });
    expect(verifierJetonService("Token x", jetons)).toEqual({
      ok: false,
      raison: "jeton_mal_forme",
    });
    expect(verifierJetonService(`Bearer ${PRECEDENT}`, jetons)).toEqual({
      ok: false,
      raison: "jeton_invalide",
    });
  });
  it("accepte le jeton courant et le précédent pendant une rotation", () => {
    const jetons = { courant: COURANT, precedent: PRECEDENT };
    expect(verifierJetonService(`Bearer ${COURANT}`, jetons)).toEqual({
      ok: true,
      generation: "courant",
    });
    expect(verifierJetonService(`Bearer ${PRECEDENT}`, jetons)).toEqual({
      ok: true,
      generation: "precedent",
    });
  });
  it("refuse un préfixe ou une troncature du bon jeton", () => {
    const jetons = { courant: COURANT };
    expect(verifierJetonService(`Bearer ${COURANT.slice(0, -1)}`, jetons).ok).toBe(false);
    expect(verifierJetonService(`Bearer ${COURANT}x`, jetons).ok).toBe(false);
  });
});
