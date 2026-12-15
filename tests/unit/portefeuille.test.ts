import { describe, expect, it } from "vitest";
import {
  aCompleter,
  FILTRE_A_COMPLETER,
  filtreMandats,
  lignesCsvPortefeuille,
  lireFiltres,
  parametresFiltres,
} from "@/lib/mandats/portefeuille";

const MOI = "0196d3a0-0000-7000-8000-000000000001";
const AUTRE = "0196d3a0-0000-7000-8000-000000000002";

describe("portefeuille : filtres", () => {
  it("par défaut : mes mandats non terminés, page 1", () => {
    const f = lireFiltres({});
    expect(f).toMatchObject({ vue: "mes", statut: "en_cours", page: 1 });
    expect(filtreMandats(f, MOI)).toEqual({
      AND: [{ membres: { some: { utilisateurId: MOI } } }, { statut: { not: "termine" } }],
    });
  });

  it("ignore les valeurs invalides au lieu d'échouer", () => {
    expect(
      lireFiltres({ vue: "x", statut: "y", responsable: "pas-un-id", canton: "Vaud", page: "-3" }),
    ).toMatchObject({ vue: "mes", statut: "en_cours", page: 1 });
    expect(lireFiltres({ canton: "Vaud" }).canton).toBeUndefined();
  });

  it("combine les filtres ; un numéro de mandat est reconnu sous toutes ses formes", () => {
    const f = lireFiltres({
      vue: "tous",
      statut: "tous",
      q: "m12",
      responsable: AUTRE,
      prestation: AUTRE,
      realisePar: "client",
      canton: "VD",
      exercice: "7",
    });
    const { AND } = filtreMandats(f, MOI) as { AND: unknown[] };
    expect(AND).toContainEqual({
      OR: [
        { client: { nom: { contains: "m12", mode: "insensitive" } } },
        { client: { numeroGroupe: { contains: "M12" } } },
        { numero: "M-000012" },
      ],
    });
    expect(AND).toContainEqual({
      membres: { some: { utilisateurId: AUTRE, role: "responsable" } },
    });
    expect(AND).toContainEqual({
      prestations: { some: { prestationId: AUTRE, realisePar: "client" } },
    });
    expect(AND).toContainEqual({ client: { canton: "VD" } });
    expect(AND).toContainEqual({ exerciceMoisDebut: 7 });
    expect(AND).not.toContainEqual({ membres: { some: { utilisateurId: MOI } } });
  });

  it("paramètres d'URL sans les valeurs par défaut", () => {
    const f = lireFiltres({ vue: "tous", canton: "GE", page: "3" });
    expect(parametresFiltres(f).toString()).toBe("vue=tous&canton=GE&page=3");
    expect(parametresFiltres(f, { page: 1 }).toString()).toBe("vue=tous&canton=GE");
    expect(parametresFiltres(lireFiltres({})).toString()).toBe("");
  });
});

describe("portefeuille : export CSV", () => {
  it("une ligne par mandat, nos prestations à part", () => {
    const lignes = lignesCsvPortefeuille(
      [
        {
          numero: "M-000001",
          statut: "actif",
          debut: new Date("2026-01-01T00:00:00Z"),
          fin: null,
          modeFacturation: "forfait",
          exerciceMoisDebut: 7,
          client: { numeroGroupe: "Z-000001", nom: "Atelier Fictif SA", canton: "VD" },
          membres: [
            { role: "responsable", utilisateur: { prenom: "Ana", nom: "Test" } },
            { role: "collaborateur", utilisateur: { prenom: "Léo", nom: "Essai" } },
          ],
          prestations: [
            { realisePar: "nous", prestation: { libelle: "Comptabilité" } },
            { realisePar: "client", prestation: { libelle: "Salaires" } },
          ],
        },
      ],
      (d) => d.toISOString().slice(0, 10),
    );
    expect(lignes).toHaveLength(2);
    expect(lignes[1]).toEqual([
      "M-000001",
      "Atelier Fictif SA",
      "Z-000001",
      "VD",
      "Actif",
      "Ana Test",
      "Léo Essai",
      "Comptabilité",
      "Salaires (le client)",
      "Forfait",
      "juillet à juin",
      "2026-01-01",
      "",
    ]);
  });
});

describe("portefeuille : mandats à compléter", () => {
  const complet = {
    statut: "actif" as const,
    modeFacturation: "forfait",
    tvaAssujetti: true,
    tvaMethode: "effective",
    tvaPeriodicite: "trimestrielle",
    logicielClient: null,
    logicielTenue: "Abacus",
    assurances: "chez_nous",
  };

  it("un mandat renseigné n'est pas signalé ; un non-assujetti n'a pas besoin de méthode", () => {
    expect(aCompleter(complet)).toEqual([]);
    expect(
      aCompleter({ ...complet, tvaAssujetti: false, tvaMethode: null, tvaPeriodicite: null }),
    ).toEqual([]);
  });

  it("un mandat repris (tout vide) manque de tout ; un mandat terminé n'est jamais signalé", () => {
    const repris = {
      ...complet,
      modeFacturation: null,
      tvaAssujetti: null,
      tvaMethode: null,
      tvaPeriodicite: null,
      logicielTenue: null,
      assurances: "inconnu",
    };
    expect(aCompleter(repris)).toEqual(["facturation", "tva", "logiciels", "assurances"]);
    expect(aCompleter({ ...repris, statut: "termine" })).toEqual([]);
    expect(aCompleter({ ...complet, tvaPeriodicite: null })).toEqual(["tva"]);
  });

  it("le filtre « à compléter » se lit dans l'URL et s'ajoute aux autres", () => {
    const f = lireFiltres({ incomplets: "1" });
    expect(f.incomplets).toBe("1");
    expect(filtreMandats(f, MOI).AND).toContainEqual(FILTRE_A_COMPLETER);
    expect(lireFiltres({ incomplets: "oui" }).incomplets).toBeUndefined();
    expect(parametresFiltres(f).get("incomplets")).toBe("1");
  });
});
