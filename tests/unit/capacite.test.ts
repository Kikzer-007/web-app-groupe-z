import { describe, expect, it } from "vitest";
import {
  bornesMois,
  bornesSemaine,
  enSousOccupation,
  enSurcharge,
  joursFeriesVaud,
  lundiDe,
  paques,
  pourcentCourt,
  schemaJourFerie,
  sommer,
  taux,
  type SommesCapacite,
} from "@/lib/capacite/regles";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const s = (v: Partial<SommesCapacite>): SommesCapacite => ({
  capacite: 0,
  feries: 0,
  absences: 0,
  clientsValides: 0,
  clientsAutres: 0,
  interneValides: 0,
  interneAutres: 0,
  prevues: 0,
  tachesSansPrevision: 0,
  ...v,
});

describe("capacité (FMS lot 4)", () => {
  it("calcule Pâques et les jours fériés vaudois", () => {
    expect(iso(paques(2026))).toBe("2026-04-05");
    expect(iso(paques(2027))).toBe("2027-03-28");
    expect(iso(paques(2024))).toBe("2024-03-31");
    const f2026 = joursFeriesVaud(2026).map((j) => [iso(j.date), j.libelle, j.canton]);
    expect(f2026).toEqual([
      ["2026-01-01", "Nouvel An", "VD"],
      ["2026-01-02", "Saint-Berchtold", "VD"],
      ["2026-04-03", "Vendredi saint", "VD"],
      ["2026-04-06", "Lundi de Pâques", "VD"],
      ["2026-05-14", "Ascension", "VD"],
      ["2026-05-25", "Lundi de Pentecôte", "VD"],
      ["2026-08-01", "Fête nationale", null],
      ["2026-09-21", "Lundi du Jeûne fédéral", "VD"],
      ["2026-12-25", "Noël", "VD"],
    ]);
    // 2027 : le 1er septembre est un mercredi ; Jeûne le 20.
    expect(iso(joursFeriesVaud(2027)[7]!.date)).toBe("2027-09-20");
  });

  it("borne la semaine au lundi et le mois civil", () => {
    expect(iso(lundiDe(new Date("2026-03-08T12:00:00Z")))).toBe("2026-03-02");
    expect(iso(lundiDe(new Date("2026-03-02T00:00:00Z")))).toBe("2026-03-02");
    const semaine = bornesSemaine(new Date("2026-12-31T00:00:00Z"));
    expect([iso(semaine.du), iso(semaine.au)]).toEqual(["2026-12-28", "2027-01-03"]);
    const mois = bornesMois(new Date("2026-02-10T00:00:00Z"));
    expect([iso(mois.du), iso(mois.au)]).toEqual(["2026-02-01", "2026-02-28"]);
  });

  it("deux taux jamais confondus ; validées seules pour une période close", () => {
    const x = s({
      capacite: 2400,
      clientsValides: 1200,
      clientsAutres: 240,
      interneValides: 240,
      prevues: 2880,
    });
    expect(taux(x, { valideesSeules: true })).toEqual({
      occupation: 0.6,
      productif: 0.5,
      charge: 1.2,
    });
    expect(taux(x, { valideesSeules: false })).toEqual({
      occupation: 0.7,
      productif: 0.6,
      charge: 1.2,
    });
    expect(taux(s({}), { valideesSeules: true })).toEqual({
      occupation: null,
      productif: null,
      charge: null,
    });
    expect(pourcentCourt(0.754)).toBe("75 %");
    expect(pourcentCourt(null)).toBe("—");
  });

  it("surcharge au-delà de 110 % de charge prévue ; sous-occupation sous 60 %", () => {
    expect(enSurcharge(s({ capacite: 2400, prevues: 2640 }))).toBe(false);
    expect(enSurcharge(s({ capacite: 2400, prevues: 2700 }))).toBe(true);
    expect(enSurcharge(s({ capacite: 0, prevues: 600 }))).toBe(false);
    expect(enSousOccupation(s({ capacite: 2400, clientsValides: 1400 }))).toBe(true);
    expect(enSousOccupation(s({ capacite: 2400, clientsValides: 1440 }))).toBe(false);
    expect(sommer([s({ capacite: 100, prevues: 15 }), s({ capacite: 50 })])).toMatchObject({
      capacite: 150,
      prevues: 15,
    });
  });

  it("lit un jour férié : date, libellé, canton facultatif", () => {
    expect(
      schemaJourFerie.parse({ date: "2026-12-31", libelle: " Saint-Sylvestre ", canton: "" }),
    ).toEqual({
      date: new Date("2026-12-31T00:00:00Z"),
      libelle: "Saint-Sylvestre",
      canton: undefined,
    });
    expect(schemaJourFerie.safeParse({ date: "31.12.2026", libelle: "X" }).success).toBe(false);
    expect(schemaJourFerie.safeParse({ date: "2026-12-31", libelle: " " }).success).toBe(false);
  });
});
