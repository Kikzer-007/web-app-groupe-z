import { describe, expect, it } from "vitest";
import {
  deroule,
  libellePeriode,
  periodeDe,
  periodeDecalee,
  periodesProposees,
  periodeValide,
  planifierLancement,
  schemaEtape,
  type EtapeModele,
} from "@/lib/processus/regles";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function etape(n: number, partiel: Partial<EtapeModele> = {}): EtapeModele {
  return {
    id: ID(n),
    ordre: n,
    titre: `Étape ${n}`,
    description: null,
    role: null,
    delaiJours: 2,
    dureePrevueMinutes: null,
    prestationId: null,
    dependDe: [],
    ...partiel,
  };
}

describe("périodes", () => {
  const vendredi = new Date("2026-12-18T00:00:00Z");

  it("donne la période d'une date selon le rythme", () => {
    expect(periodeDe("mensuelle", vendredi)).toBe("2026-12");
    expect(periodeDe("trimestrielle", vendredi)).toBe("2026-T4");
    expect(periodeDe("semestrielle", vendredi)).toBe("2026-S2");
    expect(periodeDe("annuelle", vendredi)).toBe("2026");
    expect(periodeDe("aucune", vendredi)).toBe("2026-12-18");
  });

  it("décale les périodes par-dessus le changement d'année", () => {
    expect(periodeDecalee("mensuelle", "2026-12", 1)).toBe("2027-01");
    expect(periodeDecalee("mensuelle", "2026-01", -1)).toBe("2025-12");
    expect(periodeDecalee("trimestrielle", "2026-T4", 1)).toBe("2027-T1");
    expect(periodeDecalee("trimestrielle", "2026-T1", -1)).toBe("2025-T4");
    expect(periodeDecalee("semestrielle", "2026-S1", -1)).toBe("2025-S2");
    expect(periodeDecalee("annuelle", "2026", -1)).toBe("2025");
  });

  it("propose la précédente, la courante et la suivante (aujourd'hui pour un ponctuel)", () => {
    expect(periodesProposees("trimestrielle", vendredi)).toEqual(["2026-T3", "2026-T4", "2027-T1"]);
    expect(periodesProposees("aucune", vendredi)).toEqual(["2026-12-18"]);
  });

  it("valide la forme de la période selon le rythme", () => {
    expect(periodeValide("trimestrielle", "2026-T4")).toBe(true);
    expect(periodeValide("trimestrielle", "2026-T5")).toBe(false);
    expect(periodeValide("annuelle", "2026-12")).toBe(false);
    expect(periodeValide("mensuelle", "2026-13")).toBe(false);
  });

  it("écrit les périodes en clair", () => {
    expect(libellePeriode("2026-12")).toBe("décembre 2026");
    expect(libellePeriode("2026-T1")).toBe("1er trimestre 2026");
    expect(libellePeriode("2026-T4")).toBe("4e trimestre 2026");
    expect(libellePeriode("2026-S2")).toBe("2e semestre 2026");
    expect(libellePeriode("2026")).toBe("2026");
    expect(libellePeriode("2026-12-18")).toBe("18.12.2026");
  });
});

describe("planifierLancement", () => {
  const aujourdhui = new Date("2026-12-18T00:00:00Z"); // vendredi
  const mandat = {
    prestations: [
      { prestationId: "p-bouclement", realisePar: "nous" as const },
      { prestationId: "p-fiscal", realisePar: "client" as const },
    ],
    membres: [
      { utilisateurId: "anne", role: "responsable" as const },
      { utilisateurId: "bruno", role: "gestionnaire" as const },
    ],
  };

  it("confie chaque étape au rôle, sinon au responsable du mandat", () => {
    const { taches } = planifierLancement(
      [etape(1, { role: "gestionnaire" }), etape(2, { role: "controleur" }), etape(3)],
      mandat,
      "lanceur",
      aujourdhui,
    );
    expect(taches.map((t) => [t.responsableId, t.responsableDeRepli])).toEqual([
      ["bruno", false],
      ["anne", true],
      ["anne", false],
    ]);
  });

  it("confie au lanceur quand le mandat n'a pas de responsable", () => {
    const { taches } = planifierLancement(
      [etape(1)],
      { prestations: [], membres: [] },
      "lanceur",
      aujourdhui,
    );
    expect(taches[0]!.responsableId).toBe("lanceur");
  });

  it("donne une échéance en jours ouvrables aux étapes sans dépendance seulement", () => {
    const { taches } = planifierLancement(
      [etape(1, { delaiJours: 3 }), etape(2, { dependDe: [ID(1)] })],
      mandat,
      "lanceur",
      aujourdhui,
    );
    // Vendredi + 3 jours ouvrables = mercredi.
    expect(taches[0]!.echeance).toEqual(new Date("2026-12-23T00:00:00Z"));
    expect(taches[1]!.echeance).toBeNull();
    expect(taches[1]!.dependDe).toEqual([ID(1)]);
  });

  it("ignore une étape dont la prestation n'est pas réalisée par nous et relie ses suivantes", () => {
    const { taches, ignorees } = planifierLancement(
      [
        etape(1, { prestationId: "p-bouclement" }),
        etape(2, { prestationId: "p-fiscal", dependDe: [ID(1)] }),
        etape(3, { prestationId: "p-absente", dependDe: [ID(2)] }),
        etape(4, { dependDe: [ID(3)] }),
      ],
      mandat,
      "lanceur",
      aujourdhui,
    );
    expect(ignorees.map((e) => e.etapeId)).toEqual([ID(2), ID(3)]);
    expect(taches.map((t) => t.etapeId)).toEqual([ID(1), ID(4)]);
    expect(taches[1]!.dependDe).toEqual([ID(1)]);
  });

  it("une suivante dont tous les préalables sont ignorés démarre au lancement", () => {
    const { taches } = planifierLancement(
      [etape(1, { prestationId: "p-fiscal" }), etape(2, { dependDe: [ID(1)], delaiJours: 1 })],
      mandat,
      "lanceur",
      aujourdhui,
    );
    expect(taches).toHaveLength(1);
    expect(taches[0]!.dependDe).toEqual([]);
    expect(taches[0]!.echeance).toEqual(new Date("2026-12-21T00:00:00Z"));
  });
});

describe("deroule", () => {
  it("prend le plus long chemin des délais", () => {
    const fins = deroule([
      etape(1, { delaiJours: 10 }),
      etape(2, { delaiJours: 2 }),
      etape(3, { delaiJours: 3, dependDe: [ID(1), ID(2)] }),
      etape(4, { delaiJours: 1, dependDe: [ID(3)] }),
    ]);
    expect([...fins.values()]).toEqual([10, 2, 13, 14]);
  });
});

describe("schemaEtape", () => {
  const base = { modeleId: ID(9), ordre: "1", titre: "Saisir", delaiJours: "5" };

  it("lit la durée en heures au quart d'heure et les dépendances cochées", () => {
    const lu = schemaEtape.parse({ ...base, dureePrevue: "1,5", dependDe: ID(1) });
    expect(lu.dureePrevue).toBe(90);
    expect(lu.dependDe).toEqual([ID(1)]);
    expect(lu.role).toBeUndefined();
  });

  it("refuse une durée hors quart d'heure et un délai trop long", () => {
    expect(schemaEtape.safeParse({ ...base, dureePrevue: "0,1" }).success).toBe(false);
    expect(schemaEtape.safeParse({ ...base, delaiJours: "400" }).success).toBe(false);
  });
});
