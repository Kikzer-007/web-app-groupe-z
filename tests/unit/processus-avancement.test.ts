import { describe, expect, it } from "vitest";
import {
  compterAvancement,
  etatEtape,
  lireFiltresAvancement,
  parametresAvancement,
} from "@/lib/processus/avancement";
import { bornesPeriode, periodeALancer, schemaModele } from "@/lib/processus/regles";

const jour = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("periodeALancer", () => {
  it("lance la période en cours ou la période écoulée", () => {
    expect(periodeALancer("debut_periode", "mensuelle", jour("2027-01-04"))).toBe("2027-01");
    expect(periodeALancer("fin_periode", "trimestrielle", jour("2027-01-04"))).toBe("2026-T4");
    expect(periodeALancer("fin_periode", "annuelle", jour("2027-01-04"))).toBe("2026");
  });

  it("ne lance que pendant les 31 premiers jours de la période en cours", () => {
    expect(periodeALancer("fin_periode", "annuelle", jour("2027-01-31"))).toBe("2026");
    expect(periodeALancer("fin_periode", "annuelle", jour("2027-02-01"))).toBeNull();
    expect(periodeALancer("debut_periode", "trimestrielle", jour("2026-11-15"))).toBeNull();
  });

  it("jamais pour un modèle manuel ou ponctuel", () => {
    expect(periodeALancer("manuel", "mensuelle", jour("2027-01-04"))).toBeNull();
    expect(periodeALancer("debut_periode", "aucune", jour("2027-01-04"))).toBeNull();
  });
});

describe("bornesPeriode", () => {
  it("donne le début et le lendemain de la fin", () => {
    expect(bornesPeriode("2026-T4")).toEqual({ du: jour("2026-10-01"), au: jour("2027-01-01") });
    expect(bornesPeriode("2026-S1")).toEqual({ du: jour("2026-01-01"), au: jour("2026-07-01") });
    expect(bornesPeriode("2026-12")).toEqual({ du: jour("2026-12-01"), au: jour("2027-01-01") });
    expect(bornesPeriode("2026")).toEqual({ du: jour("2026-01-01"), au: jour("2027-01-01") });
    expect(bornesPeriode("2026-12-31")).toEqual({ du: jour("2026-12-31"), au: jour("2027-01-01") });
  });
});

describe("schemaModele", () => {
  const base = { entite: "fiduciaire", libelle: "TVA", recurrence: "trimestrielle", actif: "on" };
  it("exige une prestation liée pour un lancement automatique", () => {
    expect(schemaModele.safeParse({ ...base, lancement: "fin_periode" }).success).toBe(false);
    expect(
      schemaModele.safeParse({
        ...base,
        lancement: "fin_periode",
        prestationId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(true);
    expect(schemaModele.parse(base).lancement).toBe("manuel");
  });
});

describe("etatEtape", () => {
  const aujourdhui = jour("2026-12-18");
  it("traduit le statut de la tâche, avec le retard", () => {
    expect(etatEtape(undefined, aujourdhui)).toBe("absente");
    expect(etatEtape({ statut: "terminee", echeance: jour("2026-12-01") }, aujourdhui)).toBe(
      "fait",
    );
    expect(etatEtape({ statut: "a_faire", echeance: jour("2026-12-17") }, aujourdhui)).toBe(
      "en_retard",
    );
    expect(etatEtape({ statut: "en_cours", echeance: jour("2026-12-18") }, aujourdhui)).toBe(
      "en_cours",
    );
    expect(etatEtape({ statut: "attente_client", echeance: jour("2026-12-01") }, aujourdhui)).toBe(
      "chez_client",
    );
    expect(etatEtape({ statut: "en_attente", echeance: null }, aujourdhui)).toBe("en_attente");
  });

  it("compte l'avancement sans les étapes non prévues", () => {
    expect(compterAvancement(["fait", "annulee", "en_cours", "absente"])).toEqual({
      faites: 2,
      total: 3,
    });
  });
});

describe("filtres d'avancement", () => {
  it("ignore les valeurs invalides et les reprend pour l'export", () => {
    const filtres = lireFiltresAvancement(
      new URLSearchParams({ periode: "2026-T9", retard: "1", statut: "tous", modele: "x" }),
    );
    expect(filtres).toEqual({
      modele: undefined,
      periode: undefined,
      responsable: undefined,
      retard: "1",
      statut: "tous",
    });
    expect(parametresAvancement(filtres)).toEqual({ retard: "1", statut: "tous" });
  });
});
