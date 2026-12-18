import { describe, expect, it } from "vitest";
import {
  celluleEnHeures,
  cleLigne,
  heuresMinutes,
  jourOuvert,
  joursDeSemaine,
  libelleSemaine,
  lireCellule,
  lireCleLigne,
  lundiDeSemaine,
  schemaTempsTache,
  semaineDecalee,
  semaineIso,
} from "@/lib/temps/regles";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const ID = "0194b1f0-0000-7000-8000-000000000001";
const ID2 = "0194b1f0-0000-7000-8000-000000000002";

describe("semaines ISO", () => {
  it("numérote les semaines, y compris à cheval sur deux années", () => {
    expect(semaineIso(d("2026-12-18"))).toBe("2026-W51");
    expect(semaineIso(d("2027-01-01"))).toBe("2026-W53");
    expect(semaineIso(d("2027-01-04"))).toBe("2027-W01");
    expect(semaineIso(d("2025-12-29"))).toBe("2026-W01");
  });
  it("retrouve le lundi et refuse une semaine inexistante", () => {
    expect(lundiDeSemaine("2026-W51")?.toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(lundiDeSemaine("2026-W53")?.toISOString().slice(0, 10)).toBe("2026-12-28");
    expect(lundiDeSemaine("2027-W53")).toBeNull();
    expect(lundiDeSemaine("2026-W00")).toBeNull();
    expect(lundiDeSemaine("n'importe")).toBeNull();
  });
  it("décale et décrit une semaine", () => {
    expect(semaineDecalee("2026-W53", 1)).toBe("2027-W01");
    expect(semaineDecalee("2027-W01", -1)).toBe("2026-W53");
    expect(joursDeSemaine("2026-W51")).toHaveLength(7);
    expect(libelleSemaine("2026-W51")).toBe("Semaine 51, du 14.12 au 20.12.2026");
  });
});

describe("jours ouverts (L2-3)", () => {
  it("jusqu'au dimanche de la semaine en cours, pas au-delà", () => {
    const vendredi = d("2026-12-18");
    expect(jourOuvert(d("2026-12-20"), vendredi)).toBe(true);
    expect(jourOuvert(d("2026-12-21"), vendredi)).toBe(false);
  });
  it("le mois précédent reste ouvert jusqu'au 5", () => {
    expect(jourOuvert(d("2026-11-30"), d("2026-12-05"))).toBe(true);
    expect(jourOuvert(d("2026-11-30"), d("2026-12-06"))).toBe(false);
    expect(jourOuvert(d("2026-10-31"), d("2026-12-02"))).toBe(false);
    expect(jourOuvert(d("2026-12-31"), d("2027-01-04"))).toBe(true);
  });
});

describe("cellules", () => {
  it("lit des heures au quart d'heure", () => {
    expect(lireCellule("")).toBe(0);
    expect(lireCellule("1,5")).toBe(90);
    expect(lireCellule("1:15")).toBe(75);
    expect(lireCellule("0.25")).toBe(15);
    expect(lireCellule("1,1")).toBeNull();
    expect(lireCellule("25")).toBeNull();
    expect(lireCellule("abc")).toBeNull();
  });
  it("affiche des heures", () => {
    expect(celluleEnHeures(90)).toBe("1,5");
    expect(celluleEnHeures(0)).toBe("");
    expect(heuresMinutes(450)).toBe("7:30");
  });
});

describe("clés de ligne", () => {
  it("aller-retour d'une ligne client et d'une ligne activité", () => {
    const client = {
      clientId: ID,
      mandatId: ID2,
      tacheId: null,
      prestationId: null,
      activiteId: null,
      facturable: true,
    };
    expect(lireCleLigne(cleLigne(client))).toEqual(client);
    const activite = {
      ...client,
      clientId: null,
      mandatId: null,
      activiteId: ID,
      facturable: false,
    };
    expect(lireCleLigne(cleLigne(activite))).toEqual(activite);
  });
  it("refuse une ligne incohérente", () => {
    expect(lireCleLigne(`${ID}.-.-.-.${ID2}.0`)).toBeNull(); // client et activité
    expect(lireCleLigne(`-.-.-.-.${ID}.1`)).toBeNull(); // activité facturable
    expect(lireCleLigne("-.-.-.-.-.0")).toBeNull(); // ni l'un ni l'autre
    expect(lireCleLigne("x.-.-.-.-.0")).toBeNull();
  });
});

describe("saisie depuis une tâche", () => {
  it("exige une durée au quart d'heure", () => {
    const base = { tacheId: ID, date: "2026-12-18", facturable: "1" };
    expect(schemaTempsTache.parse({ ...base, duree: "1,5" })).toMatchObject({
      duree: 90,
      facturable: true,
    });
    expect(schemaTempsTache.safeParse({ ...base, duree: "0" }).success).toBe(false);
    expect(schemaTempsTache.safeParse({ ...base, duree: "1,1" }).success).toBe(false);
  });
});
