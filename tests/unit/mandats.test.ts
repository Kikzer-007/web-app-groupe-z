import { describe, expect, it } from "vitest";
import { messageMandat } from "@/lib/mandats/erreurs";
import {
  champsModifies,
  estEnCours,
  libelleExercice,
  motifRequis,
  nousNousOccuponsDe,
  schemaApercuMandat,
  schemaCreationMandat,
  schemaStatutMandat,
  transitionAdmise,
} from "@/lib/mandats/regles";

const ID = "0196d3a0-0000-7000-8000-000000000001";

describe("mandats : cycle de vie (L1-2)", () => {
  it("admet les transitions du plan et elles seules", () => {
    expect(transitionAdmise("en_preparation", "actif")).toBe(true);
    expect(transitionAdmise("en_preparation", "suspendu")).toBe(false);
    expect(transitionAdmise("suspendu", "actif")).toBe(true);
    expect(transitionAdmise("en_resiliation", "suspendu")).toBe(false);
    expect(transitionAdmise("termine", "actif")).toBe(false);
  });

  it("exige un motif pour suspendre, résilier, terminer", () => {
    expect(
      ["actif", "suspendu", "en_resiliation", "termine"].map((s) => motifRequis(s as never)),
    ).toEqual([false, true, true, true]);
    expect(estEnCours("suspendu")).toBe(true);
    expect(estEnCours("en_preparation")).toBe(false);
  });

  it("valide le changement de statut", () => {
    const base = { mandatId: ID };
    expect(schemaStatutMandat.safeParse({ ...base, statut: "actif" }).success).toBe(false);
    expect(
      schemaStatutMandat.safeParse({ ...base, statut: "actif", debut: "2026-01-01" }).success,
    ).toBe(true);
    expect(schemaStatutMandat.safeParse({ ...base, statut: "suspendu", motif: "ab" }).success).toBe(
      false,
    );
    expect(
      schemaStatutMandat.safeParse({ ...base, statut: "termine", motif: "Fin du mandat" }).success,
    ).toBe(false);
    expect(
      schemaStatutMandat.safeParse({
        ...base,
        statut: "termine",
        motif: "Fin du mandat",
        fin: "2026-12-31",
      }).success,
    ).toBe(true);
  });
});

describe("mandats : saisie", () => {
  it("création : responsable obligatoire, prestations facultatives", () => {
    expect(schemaCreationMandat.safeParse({ clientId: ID }).success).toBe(false);
    const lu = schemaCreationMandat.parse({ clientId: ID, responsableId: ID, remarques: " " });
    expect(lu.prestationIds).toEqual([]);
    expect(lu.remarques).toBeUndefined();
  });

  it("aperçu : le volet TVA seulement pour un assujetti", () => {
    const base = { mandatId: ID, exerciceMoisDebut: "7", assurances: "inconnu" };
    expect(schemaApercuMandat.parse({ ...base, tvaAssujetti: "" }).tvaAssujetti).toBeUndefined();
    expect(
      schemaApercuMandat.safeParse({ ...base, tvaAssujetti: "non", tvaMethode: "tdfn" }).success,
    ).toBe(false);
    const lu = schemaApercuMandat.parse({ ...base, tvaAssujetti: "oui", tvaMethode: "tdfn" });
    expect(lu).toMatchObject({ tvaAssujetti: true, tvaMethode: "tdfn", exerciceMoisDebut: 7 });
    expect(schemaApercuMandat.safeParse({ ...base, exerciceMoisDebut: "13" }).success).toBe(false);
  });
});

describe("mandats : affichage", () => {
  it("« nous nous occupons de » ne garde que nos prestations", () => {
    expect(
      nousNousOccuponsDe([
        { realisePar: "nous", libelle: "Comptabilité" },
        { realisePar: "client", libelle: "Salaires" },
        { realisePar: "nous", libelle: "Bouclement" },
      ]),
    ).toEqual(["Comptabilité", "Bouclement"]);
  });

  it("exercice décalé", () => {
    expect(libelleExercice(1)).toBe("janvier à décembre");
    expect(libelleExercice(7)).toBe("juillet à juin");
  });

  it("historique : colonnes changées en libellés", () => {
    expect(
      champsModifies(
        { statut: "actif", remarques: null, updated_at: "a" },
        { statut: "suspendu", remarques: null, updated_at: "b", motif_statut: "x" },
      ),
    ).toEqual(["statut", "motif"]);
    expect(champsModifies(null, { statut: "actif" })).toEqual([]);
  });

  it("messages des refus de la base", () => {
    expect(messageMandat(new Error("ERROR: Un mandat en cours a un responsable. (23514)"))).toBe(
      "Un mandat en cours a un responsable.",
    );
    expect(messageMandat(new Error('duplicate key "mandat_un_en_cours"'))).toMatch(
      /déjà un mandat/,
    );
    expect(messageMandat(new Error("Passage de « actif » à « en_preparation » non admis."))).toBe(
      "Ce changement de statut n'est pas admis.",
    );
    expect(messageMandat(new Error("new row violates row-level security policy"))).toMatch(
      /refusée/,
    );
  });
});
