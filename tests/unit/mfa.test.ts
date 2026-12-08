import { describe, expect, it } from "vitest";
import { decouperNom, verifierAuthentificationForte } from "@/lib/auth/mfa";

describe("verifierAuthentificationForte", () => {
  it("accepte un jeton Entra avec mfa", () => {
    expect(verifierAuthentificationForte({ amr: ["pwd", "mfa"] })).toEqual({
      ok: true,
      methodes: ["pwd", "mfa"],
    });
  });
  it("accepte fido et ngcmfa", () => {
    expect(verifierAuthentificationForte({ amr: ["fido"] }).ok).toBe(true);
    expect(verifierAuthentificationForte({ amr: ["NGCMFA"] }).ok).toBe(true);
  });
  it("refuse un mot de passe seul", () => {
    expect(verifierAuthentificationForte({ amr: ["pwd"] })).toEqual({
      ok: false,
      raison: "mfa_absente",
      methodes: ["pwd"],
    });
  });
  it("refuse l'absence de revendication quand elle est exigée", () => {
    expect(verifierAuthentificationForte({ sub: "x" })).toMatchObject({
      ok: false,
      raison: "amr_absente",
    });
    expect(verifierAuthentificationForte(null)).toMatchObject({ ok: false, raison: "amr_absente" });
  });
  it("tolère l'absence seulement si l'exigence est levée", () => {
    expect(verifierAuthentificationForte({}, { exiger: false }).ok).toBe(true);
    expect(verifierAuthentificationForte({ amr: ["pwd"] }, { exiger: false }).ok).toBe(true);
  });
  it("lit une chaîne JSON ou séparée par des espaces", () => {
    expect(verifierAuthentificationForte({ amr: '["pwd","mfa"]' }).ok).toBe(true);
    expect(verifierAuthentificationForte({ amr: "pwd mfa" }).ok).toBe(true);
  });
  it("refuse une revendication mal formée", () => {
    expect(verifierAuthentificationForte({ amr: 42 })).toMatchObject({
      ok: false,
      raison: "amr_invalide",
    });
    expect(verifierAuthentificationForte({ amr: [1, 2] })).toMatchObject({
      ok: false,
      raison: "amr_invalide",
    });
  });
});

describe("decouperNom", () => {
  it("sépare prénom et nom composé", () => {
    expect(decouperNom("Claire Dupont Favre", "c@x.ch")).toEqual({
      prenom: "Claire",
      nom: "Dupont Favre",
    });
  });
  it("retombe sur l'e-mail sans nom", () => {
    expect(decouperNom("", "jean.muller@x.ch")).toEqual({ prenom: "jean.muller", nom: "" });
    expect(decouperNom(undefined, "x@y.ch")).toEqual({ prenom: "x", nom: "" });
  });
  it("gère un seul mot", () => {
    expect(decouperNom("Madonna", "m@x.ch")).toEqual({ prenom: "Madonna", nom: "" });
  });
});
