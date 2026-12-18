import { describe, expect, it } from "vitest";
import {
  chargeParPersonne,
  debutSemaine,
  filtresActifs,
  heures,
  lireFiltresTaches,
  parametresFiltres,
  porteeEffective,
  semainesAffichees,
  urlTaches,
  type TacheCharge,
} from "@/lib/taches/vues";

/** FMS lot 2, étape 2.2 : filtres, vues et charge par personne. */

const id = "0193b7c0-0000-7000-8000-000000000001";
const vendredi = new Date("2026-12-18T00:00:00Z");

describe("vues des tâches : filtres", () => {
  it("lit les filtres et ignore les valeurs invalides", () => {
    const f = lireFiltresTaches(
      new URLSearchParams({
        vue: "tableau",
        portee: "equipe",
        responsable: id,
        client: "123",
        mandat: "m-45",
        statut: "attente_client",
        retard: "1",
        mois: "2026-12",
        entite: "fiduciaire",
      }),
    );
    expect(f).toEqual({
      vue: "tableau",
      portee: "equipe",
      responsable: id,
      client: "Z-000123",
      mandat: "M-000045",
      statut: "attente_client",
      retard: "1",
      mois: "2026-12",
      entite: "fiduciaire",
    });
    const invalides = lireFiltresTaches({
      vue: "kanban",
      portee: "monde",
      responsable: "x",
      statut: "perdue",
      mois: "2026-13",
      retard: "oui",
      client: "abc",
    });
    expect(Object.values(invalides).every((v) => v === undefined)).toBe(true);
  });

  it("la portée par défaut dépend de la vue", () => {
    expect(porteeEffective({}, "liste")).toBe("miennes");
    expect(porteeEffective({}, "personne")).toBe("equipe");
    expect(porteeEffective({ portee: "toutes" }, "personne")).toBe("toutes");
  });

  it("repère les filtres actifs et construit les URL sans la vue ni les vides", () => {
    expect(filtresActifs({})).toBe(false);
    expect(filtresActifs({ portee: "miennes", mois: "2026-12" })).toBe(false);
    expect(filtresActifs({ retard: "1" })).toBe(true);
    expect(parametresFiltres({ vue: "tableau", portee: "equipe", client: undefined })).toEqual({
      portee: "equipe",
    });
    expect(urlTaches("calendrier", { mois: "2027-01", entite: "courtage" })).toBe(
      "/taches?vue=calendrier&entite=courtage&mois=2027-01",
    );
  });
});

describe("vues des tâches : charge par personne", () => {
  const claire = { id: "c", prenom: "Claire", nom: "Courtier" };
  const anne = { id: "a", prenom: "Anne", nom: "Avant" };
  const t = (p: Partial<TacheCharge>): TacheCharge => ({
    statut: "a_faire",
    priorite: "normale",
    echeance: null,
    createdAt: vendredi,
    responsable: claire,
    dureePrevueMinutes: 60,
    ...p,
  });

  it("semaines du lundi au dimanche", () => {
    expect(debutSemaine(vendredi).toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(debutSemaine(new Date("2026-12-14T00:00:00Z")).toISOString().slice(0, 10)).toBe(
      "2026-12-14",
    );
    expect(semainesAffichees(vendredi, 2).map((d) => d.toISOString().slice(0, 10))).toEqual([
      "2026-12-14",
      "2026-12-21",
    ]);
  });

  it("répartit le temps prévu : retard, semaines, sans échéance, hors horizon", () => {
    const lignes = chargeParPersonne(
      [
        t({ echeance: new Date("2026-12-10T00:00:00Z"), dureePrevueMinutes: 30 }), // en retard
        t({ echeance: new Date("2026-12-18T00:00:00Z"), dureePrevueMinutes: 90 }), // cette semaine
        t({ echeance: new Date("2026-12-23T00:00:00Z"), dureePrevueMinutes: 120 }), // semaine 2
        t({ echeance: new Date("2027-03-01T00:00:00Z") }), // au-delà de l'horizon
        t({ echeance: null, dureePrevueMinutes: 45 }),
        t({ statut: "attente_client", echeance: new Date("2026-12-01T00:00:00Z") }),
        t({ statut: "en_attente", dureePrevueMinutes: null }),
        t({ statut: "terminee", echeance: new Date("2026-12-18T00:00:00Z") }),
        t({ responsable: anne, echeance: new Date("2026-12-19T00:00:00Z") }),
        t({ responsable: null }),
      ],
      vendredi,
    );
    expect(lignes.map((l) => l.responsable.prenom)).toEqual(["Anne", "Claire"]);
    const c = lignes[1]!;
    expect(c).toMatchObject({
      ouvertes: 7,
      enRetard: 1,
      chezClient: 1,
      enAttente: 1,
      sansDuree: 1,
      minutesEnRetard: 30,
      minutesSansEcheance: 45 + 0,
    });
    // Chez le client, échéance passée : compté dans la semaine courante, pas en retard.
    expect(c.minutesParSemaine).toEqual([90 + 60, 120, 0, 0]);
    expect(lignes[0]!.minutesParSemaine[0]).toBe(60);
  });

  it("affiche les heures", () => {
    expect(heures(0)).toBe("—");
    expect(heures(90)).toBe("1,5 h");
    expect(heures(20)).toBe("0,33 h");
  });
});
