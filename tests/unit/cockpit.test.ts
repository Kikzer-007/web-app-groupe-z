import { describe, expect, it } from "vitest";
import {
  derives,
  formaterIndicateur,
  libelleEcart,
  lireFiltresCockpit,
  lireTotaux,
  periodeClose,
  periodeN1,
  periodeVoisine,
  TUILES,
} from "@/lib/cockpit/regles";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const AUJOURDHUI = d("2026-12-22");

describe("cockpit : périodes", () => {
  it("par défaut le mois en cours ; une période invalide revient au défaut", () => {
    const f = lireFiltresCockpit({}, AUJOURDHUI);
    expect(f.periode).toMatchObject({ type: "mois", code: "2026-12", libelle: "décembre 2026" });
    expect(f.periode.du).toEqual(d("2026-12-01"));
    expect(f.periode.au).toEqual(d("2026-12-31"));
    expect(lireFiltresCockpit({ type: "trimestre", p: "2026-12" }, AUJOURDHUI).periode.code).toBe(
      "2026-T4",
    );
    expect(lireFiltresCockpit({ type: "annee", p: "1850" }, AUJOURDHUI).periode.code).toBe("2026");
    expect(
      lireFiltresCockpit({ type: "mois", entite: "banque", equipe: "x" }, AUJOURDHUI),
    ).not.toHaveProperty("entite");
  });
  it("année précédente et périodes voisines (L4-7)", () => {
    const t = lireFiltresCockpit({ type: "trimestre", p: "2026-T1" }, AUJOURDHUI).periode;
    expect(periodeN1(t)).toMatchObject({
      code: "2025-T1",
      du: d("2025-01-01"),
      au: d("2025-03-31"),
    });
    expect(periodeVoisine(t, -1).code).toBe("2025-T4");
    const m = lireFiltresCockpit({ type: "mois", p: "2026-02" }, AUJOURDHUI).periode;
    expect(periodeN1(m).au).toEqual(d("2025-02-28"));
    expect(periodeN1(lireFiltresCockpit({ type: "annee" }, AUJOURDHUI).periode).code).toBe("2025");
    expect(periodeClose(m, AUJOURDHUI)).toBe(true);
    expect(periodeClose(lireFiltresCockpit({}, AUJOURDHUI).periode, AUJOURDHUI)).toBe(false);
  });
});

describe("cockpit : indicateurs", () => {
  const t = lireTotaux([
    { code: "capacite_minutes", valeur: "6000" },
    { code: "clients_valides", valeur: "3000" },
    { code: "clients_autres", valeur: "600" },
    { code: "interne_valides", valeur: "600" },
    { code: "honoraires", valeur: "9000.00" },
    { code: "valeur_temps", valeur: "12000" },
    { code: "cout_interne", valeur: "6000" },
    { code: "inconnu", valeur: "1" },
  ]);
  it("ignore les codes inconnus", () => {
    expect(t).not.toHaveProperty("inconnu");
    expect(t.honoraires).toBe(9000);
  });
  it("période close : heures validées seules ; ouverte : en attente comprises", () => {
    expect(derives(t, true)).toEqual({
      saisies: 3600,
      occupation: 0.6,
      productif: 0.5,
      marge: 3000,
      margePourcent: 1 / 3,
      realisation: 0.75,
    });
    expect(derives(t, false)).toMatchObject({ saisies: 4200, occupation: 0.7, productif: 0.6 });
  });
  it("sans droit sur les finances ni capacité : rien n'est inventé", () => {
    expect(derives({ taches_ouvertes: 3 }, false)).toEqual({
      saisies: null,
      occupation: null,
      productif: null,
      marge: null,
      margePourcent: null,
      realisation: null,
    });
    const visibles = TUILES.filter(
      (x) =>
        x.valeur({
          totaux: { taches_ouvertes: 3 },
          derives: derives({}, false),
          enSurcharge: 0,
          sousOccupees: 0,
        }) !== undefined,
    ).map((x) => x.groupe);
    expect(new Set(visibles)).toEqual(new Set(["operations"]));
  });
  it("écarts et formats", () => {
    expect(libelleEcart(120, 100, "nombre")).toBe("+20 %");
    expect(libelleEcart(80, 100, "chf")).toBe("−20 %");
    expect(libelleEcart(0.62, 0.7, "pourcent")).toBe("−8 pt");
    expect(libelleEcart(5, 0, "nombre")).toBeNull();
    expect(libelleEcart(5, null, "nombre")).toBeNull();
    expect(formaterIndicateur(1234.5, "chf")).toMatch(/CHF.*1.?235|1.?235.*CHF/);
    expect(formaterIndicateur(150, "heures")).toBe("3 h");
    expect(formaterIndicateur(0.756, "pourcent")).toBe("76 %");
    expect(formaterIndicateur(null, "nombre")).toBe("—");
  });
  it("chaque chiffre lié ouvre une liste filtrée", () => {
    const f = lireFiltresCockpit({ type: "annee", p: "2025", entite: "fiduciaire" }, AUJOURDHUI);
    const lien = (cle: string, equipe = false) =>
      TUILES.find((x) => x.cle === cle)!.lien!(f, equipe);
    expect(lien("taches_en_retard")).toBe(
      "/taches?vue=liste&portee=toutes&entite=fiduciaire&retard=1",
    );
    expect(lien("taches_en_retard", true)).toContain("portee=equipe");
    expect(lien("mandats_depassement")).toBe(
      "/finances/rentabilite?annee=2025&entite=fiduciaire&depassement=1",
    );
    expect(lien("mandats_a_completer")).toBe("/mandats?vue=tous&incomplets=1");
  });
});
