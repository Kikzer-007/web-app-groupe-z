import { describe, expect, it } from "vitest";
import {
  entitesGerables,
  ressembleSecret,
  schemaAcces,
  schemaLienCoffre,
} from "@/lib/acces/regles";

describe("accès : lien Bitwarden", () => {
  it("accepte une fiche du coffre Bitwarden (.com ou .eu) en https", () => {
    for (const v of [
      "https://vault.bitwarden.com/#/vault?itemId=abc",
      "https://vault.bitwarden.eu/#/vault?itemId=abc",
    ]) {
      expect(schemaLienCoffre.safeParse(v).success, v).toBe(true);
    }
    expect(schemaLienCoffre.parse("")).toBeUndefined();
  });
  it("refuse tout autre domaine ou protocole", () => {
    for (const v of [
      "http://vault.bitwarden.eu/#/vault",
      "https://bitwarden.eu.example.com/",
      "https://www.example.com",
      "javascript:alert(1)",
    ]) {
      expect(schemaLienCoffre.safeParse(v).success, v).toBe(false);
    }
  });
});

describe("accès : pas de secret dans la remarque", () => {
  it("repère un mot de passe ou un code noté", () => {
    for (const v of ["mdp: Soleil2026", "Password = abc123", "mot de passe : x9y8z7", "PIN 1234"]) {
      expect(ressembleSecret(v), v).toBe(true);
    }
  });
  it("laisse passer une remarque ordinaire", () => {
    for (const v of [
      "Mot de passe dans Bitwarden",
      "Compte partagé avec la comptable",
      "Renouveler en mars",
    ]) {
      expect(ressembleSecret(v), v).toBe(false);
    }
  });
  it("le formulaire refuse une remarque contenant un mot de passe", () => {
    const lu = schemaAcces.safeParse({
      categorie: "banque",
      libelle: "e-banking",
      remarque: "mdp: Secret123",
    });
    expect(lu.success).toBe(false);
  });
});

describe("accès : qui peut gérer", () => {
  it("acces.gerer : toutes ses entités", () => {
    expect(
      entitesGerables({ entites: ["courtage", "fiduciaire"], permissions: ["acces.gerer"] }, []),
    ).toEqual(["courtage", "fiduciaire"]);
  });
  it("sinon : seulement là où il est responsable du mandat", () => {
    expect(
      entitesGerables({ entites: ["fiduciaire"], permissions: [] }, ["fiduciaire", "courtage"]),
    ).toEqual(["fiduciaire"]);
    expect(entitesGerables({ entites: ["fiduciaire"], permissions: [] }, [])).toEqual([]);
  });
});
