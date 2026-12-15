import { describe, expect, it } from "vitest";
import {
  absenceDuJour,
  contratEnVigueur,
  coutValable,
  libelleAbsencePublique,
  schemaAbsence,
  schemaContrat,
  schemaCoutHoraire,
  schemaFiche,
} from "@/lib/collaborateurs/regles";

const id = "01a2562f-d9e6-7609-9c40-a5db86356574";
const j = (d: string) => new Date(`${d}T00:00:00Z`);

describe("collaborateurs : saisie", () => {
  it("une fiche accepte des champs vides", () => {
    expect(
      schemaFiche.parse({ utilisateurId: id, fonction: "", equipeId: "", statut: "actif" }),
    ).toEqual({ utilisateurId: id, statut: "actif" });
  });

  it("un contrat vérifie le taux et l'ordre des dates", () => {
    const base = { utilisateurId: id, dateEntree: "2026-01-01", tauxActivite: "80" };
    expect(schemaContrat.parse({ ...base, heuresHebdo: "33,6" }).heuresHebdo).toBe("33.6");
    expect(schemaContrat.safeParse({ ...base, tauxActivite: "0" }).success).toBe(false);
    expect(schemaContrat.safeParse({ ...base, dateSortie: "2025-12-31" }).success).toBe(false);
  });

  it("une absence et un coût horaire exigent des dates cohérentes et un motif", () => {
    expect(
      schemaAbsence.safeParse({
        utilisateurId: id,
        du: "2026-12-20",
        au: "2026-12-19",
        type: "vacances",
      }).success,
    ).toBe(false);
    expect(
      schemaAbsence.parse({
        utilisateurId: id,
        du: "2026-12-20",
        au: "2026-12-24",
        type: "maladie",
      }).taux,
    ).toBe(100);
    expect(
      schemaCoutHoraire.safeParse({
        utilisateurId: id,
        valeur: "92.50",
        valableDu: "2026-01-01",
        motif: "",
      }).success,
    ).toBe(false);
    expect(
      schemaCoutHoraire.parse({
        utilisateurId: id,
        valeur: "1'092,50",
        valableDu: "2026-01-01",
        motif: "Budget 2026",
      }).valeur,
    ).toBe("1092.50");
  });
});

describe("collaborateurs : calculs", () => {
  it("absence du jour : la plus forte en cours", () => {
    const absences = [
      { du: j("2026-12-14"), au: j("2026-12-18"), taux: 50 },
      { du: j("2026-12-15"), au: j("2026-12-15"), taux: 100 },
    ];
    expect(absenceDuJour(absences, "2026-12-15")?.taux).toBe(100);
    expect(absenceDuJour(absences, "2026-12-16")?.taux).toBe(50);
    expect(absenceDuJour(absences, "2026-12-19")).toBeNull();
  });

  it("contrat en vigueur et coût valable : le plus récent commencé", () => {
    const contrats = [
      { dateEntree: j("2020-01-01"), dateSortie: j("2025-12-31"), taux: 100 },
      { dateEntree: j("2026-01-01"), dateSortie: null, taux: 80 },
    ];
    expect(contratEnVigueur(contrats, "2026-06-01")?.taux).toBe(80);
    expect(contratEnVigueur(contrats, "2019-06-01")).toBeNull();
    const couts = [
      { valableDu: j("2025-01-01"), valableAu: null, valeur: 80 },
      { valableDu: j("2026-01-01"), valableAu: null, valeur: 85 },
    ];
    expect(coutValable(couts, "2026-03-01")?.valeur).toBe(85);
  });

  it("une absence vue par un collègue ne dit jamais son type", () => {
    expect(libelleAbsencePublique(100)).toBe("Absent");
    expect(libelleAbsencePublique(50)).toBe("Absent à 50 %");
  });
});
