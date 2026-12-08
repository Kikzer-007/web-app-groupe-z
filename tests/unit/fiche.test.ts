import { describe, expect, it } from "vitest";
import { schemaIdentifiant, schemaLien, schemaOnglet } from "@/lib/clients/schema-fiche";
import { schemaModification } from "@/lib/clients/schema-ouverture";

const id = "0193b7c0-0000-7000-8000-000000000001";

describe("fiche client : liens et identifiants", () => {
  it("normalise le numéro groupe cible et refuse une saisie non numérique", () => {
    expect(schemaLien.parse({ clientId: id, cible: "42", type: "dirigeant" })).toMatchObject({
      cible: "Z-000042",
    });
    expect(
      schemaLien.parse({ clientId: id, cible: "z-000042", type: "filiale", libelle: " " }),
    ).toMatchObject({
      cible: "Z-000042",
      libelle: undefined,
    });
    expect(schemaLien.safeParse({ clientId: id, cible: "Dupont", type: "dirigeant" }).success).toBe(
      false,
    );
    expect(schemaLien.safeParse({ clientId: id, cible: "42", type: "inconnu" }).success).toBe(
      false,
    );
  });

  it("valide un identifiant externe et son entité optionnelle", () => {
    expect(
      schemaIdentifiant.parse({
        clientId: id,
        systeme: "abacus",
        identifiant: " 10234 ",
        entite: "",
      }),
    ).toEqual({ clientId: id, systeme: "abacus", identifiant: "10234", entite: undefined });
    expect(
      schemaIdentifiant.safeParse({ clientId: id, systeme: "abacus", identifiant: "a b" }).success,
    ).toBe(false);
    expect(
      schemaIdentifiant.safeParse({ clientId: id, systeme: "sap", identifiant: "1" }).success,
    ).toBe(false);
  });

  it("ramène un onglet inconnu à l'aperçu", () => {
    expect(schemaOnglet.parse("historique")).toBe("historique");
    expect(schemaOnglet.parse("x")).toBe("apercu");
    expect(schemaOnglet.parse(undefined)).toBe("apercu");
  });
});

describe("fiche client : modification", () => {
  it("accepte l'identité sans services ni consentement", () => {
    const r = schemaModification.safeParse({
      type: "personne",
      prenom: "Jérôme",
      nomFamille: "Müller",
      localite: "Genève",
      motifDoublon: "",
    });
    expect(r.success).toBe(true);
    expect(
      schemaModification.safeParse({ type: "personne", prenom: "", nomFamille: "M" }).success,
    ).toBe(false);
  });
});
