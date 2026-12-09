import { describe, expect, it } from "vitest";
import { interpreterRecherche, lireParametresListe, urlListe } from "@/lib/clients/recherche";

describe("liste des clients : paramètres d'URL", () => {
  it("applique les valeurs par défaut et ignore les valeurs invalides", () => {
    expect(lireParametresListe({})).toEqual({ q: "", tri: "nom", page: 1 });
    expect(lireParametresListe({ entite: "banque", tri: "x", page: "abc" })).toEqual({
      q: "",
      tri: "nom",
      page: 1,
    });
    expect(lireParametresListe({ q: ["  Müller ", "autre"], page: "3", tri: "recent" })).toEqual({
      q: "Müller",
      tri: "recent",
      page: 3,
    });
  });

  it("reconstruit l'URL sans les valeurs par défaut", () => {
    const base = lireParametresListe({ q: "dupont", entite: "courtage", page: "2" });
    expect(urlListe(base, {})).toBe("/clients?q=dupont&entite=courtage&page=2");
    expect(urlListe(base, { page: 1 })).toBe("/clients?q=dupont&entite=courtage");
    expect(urlListe(lireParametresListe({}), {})).toBe("/clients");
  });

  it("accepte le filtre de potentiel élevé et rejette les autres valeurs", () => {
    expect(lireParametresListe({ potentiel: "eleve" }).potentiel).toBe("eleve");
    expect(lireParametresListe({ potentiel: "moyen" }).potentiel).toBeUndefined();
    expect(urlListe(lireParametresListe({ potentiel: "eleve", page: "2" }), { page: 1 })).toBe(
      "/clients?potentiel=eleve",
    );
  });
});

describe("liste des clients : interprétation de la saisie", () => {
  it("reconnaît un numéro groupe, avec ou sans préfixe", () => {
    expect(interpreterRecherche("Z-000042")).toEqual({ type: "numero", valeur: "Z-000042" });
    expect(interpreterRecherche("42")).toEqual({ type: "numero", valeur: "Z-000042" });
    expect(interpreterRecherche("z 7")).toEqual({ type: "numero", valeur: "Z-000007" });
  });
  it("reconnaît un IDE valide, sinon le traite en texte", () => {
    expect(interpreterRecherche("CHE-123.456.788")).toEqual({
      type: "ide",
      valeur: "CHE-123.456.788",
    });
    expect(interpreterRecherche("che123456788")).toEqual({
      type: "ide",
      valeur: "CHE-123.456.788",
    });
    expect(interpreterRecherche("CHE-123.456.789").type).toBe("texte");
  });
  it("reconnaît un e-mail et normalise un texte libre", () => {
    expect(interpreterRecherche(" Info@Exemple.CH ")).toEqual({
      type: "email",
      valeur: "info@exemple.ch",
    });
    expect(interpreterRecherche("  Boulangerie   Müller ")).toEqual({
      type: "texte",
      valeur: "boulangerie muller",
    });
    expect(interpreterRecherche("   ")).toEqual({ type: "vide" });
  });
});
