import { describe, expect, it } from "vitest";
import {
  heuresEnTexte,
  lireAnnee,
  lireFiltresBudgets,
  lireHeures,
  lireMontant,
  schemaCopieBudget,
  schemaLigneBudget,
  tarifRetenu,
  totalBudget,
} from "@/lib/finances/regles";

const AUJOURDHUI = new Date("2026-12-20T10:00:00Z");
const MANDAT = "0193f2a0-0000-7000-8000-000000000001";

describe("finances : saisie des budgets (FMS lot 3, étape 3.0)", () => {
  it("lit les heures au quart d'heure, jusqu'à 99 999 heures", () => {
    expect(lireHeures("40")).toBe(2400);
    expect(lireHeures("12,5")).toBe(750);
    expect(lireHeures("12.25")).toBe(735);
    expect(lireHeures("12:30")).toBe(750);
    expect(lireHeures("1'200")).toBe(72_000);
    expect(lireHeures("8 h")).toBe(480);
    expect(lireHeures("0")).toBe(0);
    expect(lireHeures("1,1")).toBeNull();
    expect(lireHeures("12:75")).toBeNull();
    expect(lireHeures("-3")).toBeNull();
    expect(lireHeures("beaucoup")).toBeNull();
    expect(heuresEnTexte(750)).toBe("12,5");
    expect(heuresEnTexte(null)).toBe("");
  });

  it("lit les montants en CHF, apostrophes et virgule comprises", () => {
    expect(lireMontant("6000")).toBe("6000.00");
    expect(lireMontant("6'000.50")).toBe("6000.50");
    expect(lireMontant("6 000,5")).toBe("6000.50");
    expect(lireMontant("CHF 150")).toBe("150.00");
    expect(lireMontant("-10")).toBeNull();
    expect(lireMontant("12.345")).toBeNull();
    expect(lireMontant("abc")).toBeNull();
  });

  it("une ligne demande des heures ou des honoraires ; le tarif est positif", () => {
    const ok = schemaLigneBudget.parse({
      mandatId: MANDAT,
      annee: "2026",
      prestationId: "",
      heures: "40",
      montant: "",
      tarifHoraire: "",
      remarque: "  ",
    });
    expect(ok).toMatchObject({ annee: 2026, heures: 2400 });
    expect(ok.prestationId).toBeUndefined();
    expect(ok.montant).toBeUndefined();
    expect(ok.remarque).toBeUndefined();
    expect(schemaLigneBudget.safeParse({ mandatId: MANDAT, annee: "2026" }).success).toBe(false);
    expect(
      schemaLigneBudget.safeParse({
        mandatId: MANDAT,
        annee: "2026",
        montant: "1",
        tarifHoraire: "0",
      }).success,
    ).toBe(false);
    expect(
      schemaLigneBudget.safeParse({ mandatId: MANDAT, annee: "1999", montant: "1" }).success,
    ).toBe(false);
  });

  it("reprend un budget entre deux années différentes seulement", () => {
    expect(
      schemaCopieBudget.safeParse({ mandatId: MANDAT, de: "2025", vers: "2026" }).success,
    ).toBe(true);
    expect(
      schemaCopieBudget.safeParse({ mandatId: MANDAT, de: "2026", vers: "2026" }).success,
    ).toBe(false);
  });

  it("totalise heures et montants au centime ; retient le tarif de la ligne, sinon de la prestation", () => {
    expect(
      totalBudget([
        { minutes: 600, montant: "0.10" },
        { minutes: null, montant: "0.20" },
        { minutes: 15, montant: null },
      ]),
    ).toEqual({ minutes: 615, montant: 0.3 });
    expect(tarifRetenu({ tarifHoraire: "140" }, { tarifHoraireVente: "150" })).toBe(140);
    expect(tarifRetenu({ tarifHoraire: null }, { tarifHoraireVente: "150" })).toBe(150);
    expect(tarifRetenu({ tarifHoraire: null }, null)).toBeNull();
  });

  it("lit l'année et les filtres de la liste, l'année en cours à défaut", () => {
    expect(lireAnnee("2025", AUJOURDHUI)).toBe(2025);
    expect(lireAnnee(["2027"], AUJOURDHUI)).toBe(2027);
    expect(lireAnnee("n'importe", AUJOURDHUI)).toBe(2026);
    expect(
      lireFiltresBudgets(new URLSearchParams("annee=2025&entite=fiduciaire"), AUJOURDHUI),
    ).toEqual({ annee: 2025, entite: "fiduciaire" });
    expect(lireFiltresBudgets({ entite: "inconnue", annee: "x" }, AUJOURDHUI)).toEqual({
      annee: 2026,
    });
  });
});
