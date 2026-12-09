import { describe, expect, it } from "vitest";
import { formaterDate, formaterDateHeure, formaterMontant } from "@/lib/format";

describe("formaterDate", () => {
  it("écrit JJ.MM.AAAA", () => {
    expect(formaterDate(new Date("2026-12-08T10:00:00Z"))).toBe("08.12.2026");
  });
  it("respecte le fuseau de Zurich au passage de minuit", () => {
    expect(formaterDate(new Date("2026-06-30T22:30:00Z"))).toBe("01.07.2026");
  });
});

describe("formaterDateHeure", () => {
  it("écrit JJ.MM.AAAA HH:MM en heure locale", () => {
    expect(formaterDateHeure(new Date("2026-12-08T10:05:00Z"))).toBe("08.12.2026 11:05");
  });
});

describe("formaterMontant", () => {
  it("sépare les milliers par une apostrophe", () => {
    expect(formaterMontant(1250)).toBe("1'250.00");
    expect(formaterMontant(1234567.891)).toBe("1'234'567.89");
  });
  it("gère les petits montants et les négatifs", () => {
    expect(formaterMontant(0)).toBe("0.00");
    expect(formaterMontant(12.5)).toBe("12.50");
    expect(formaterMontant(-3000.5)).toBe("-3'000.50");
  });
  it("ajoute la devise à la demande", () => {
    expect(formaterMontant(99.9, { devise: true })).toBe("CHF 99.90");
  });
  it("refuse un montant non fini", () => {
    expect(() => formaterMontant(Number.NaN)).toThrow(RangeError);
  });
});

describe("nomCollaborateur", () => {
  it("affiche le nom, ou une mention neutre quand RLS cache le collaborateur", async () => {
    const { nomCollaborateur } = await import("@/lib/format");
    expect(nomCollaborateur({ prenom: "Claire", nom: "Courtier" })).toBe("Claire Courtier");
    expect(nomCollaborateur(null)).toBe("Collaborateur d'une autre entité");
    expect(nomCollaborateur(undefined)).toBe("Collaborateur d'une autre entité");
  });
});
