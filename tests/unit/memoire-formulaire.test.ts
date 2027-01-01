import { describe, expect, it } from "vitest";
import {
  ciblesRestauration,
  erreurEnvoi,
  instantaneFormulaire,
  type DescriptionChamp,
} from "@/lib/formulaire/memoire";
import { schemaTache } from "@/lib/taches/regles";

describe("instantaneFormulaire", () => {
  it("garde les valeurs multiples dans l'ordre et ignore les fichiers", () => {
    const donnees = new FormData();
    donnees.append("titre", "Relevés");
    donnees.append("roles", "a");
    donnees.append("roles", "b");
    donnees.append("piece", new File(["x"], "x.pdf"));
    expect(instantaneFormulaire(donnees)).toEqual({ titre: ["Relevés"], roles: ["a", "b"] });
  });
});

describe("ciblesRestauration", () => {
  const instantane = {
    retour: ["/taches"],
    titre: ["Relevés"],
    ligne: ["un", "deux"],
    urgent: ["on"],
    priorite: ["haute"],
    entites: ["ZF", "ZR"],
  };

  it("remet textes, cases, radios et listes multiples", () => {
    const champs: DescriptionChamp[] = [
      { genre: "valeur", nom: "retour", figee: true },
      { genre: "valeur", nom: "titre" },
      { genre: "case", nom: "urgent", valeur: "on" },
      { genre: "case", nom: "archive", valeur: "on" },
      { genre: "case", nom: "priorite", valeur: "normale" },
      { genre: "case", nom: "priorite", valeur: "haute" },
      { genre: "options", nom: "entites" },
      { genre: "ignore" },
    ];
    expect(ciblesRestauration(champs, instantane)).toEqual([
      null,
      { genre: "valeur", valeur: "Relevés" },
      { genre: "case", coche: true },
      { genre: "case", coche: false },
      { genre: "case", coche: false },
      { genre: "case", coche: true },
      { genre: "options", selection: ["ZF", "ZR"] },
      null,
    ]);
  });

  it("répartit les valeurs entre champs de même nom, sans toucher aux champs absents", () => {
    const champs: DescriptionChamp[] = [
      { genre: "valeur", nom: "ligne" },
      { genre: "valeur", nom: "ligne" },
      { genre: "valeur", nom: "ligne" },
      { genre: "valeur", nom: "inconnu" },
      { genre: "options", nom: "vide" },
    ];
    expect(ciblesRestauration(champs, instantane)).toEqual([
      { genre: "valeur", valeur: "un" },
      { genre: "valeur", valeur: "deux" },
      null,
      null,
      { genre: "options", selection: [] },
    ]);
  });

  it("un champ caché compte dans l'ordre mais n'est pas remis", () => {
    const champs: DescriptionChamp[] = [
      { genre: "valeur", nom: "ligne", figee: true },
      { genre: "valeur", nom: "ligne" },
    ];
    expect(ciblesRestauration(champs, instantane)).toEqual([
      null,
      { genre: "valeur", valeur: "deux" },
    ]);
  });
});

describe("erreurEnvoi", () => {
  it("lit `?erreur=` après la redirection de l'action", () => {
    expect(erreurEnvoi(new URLSearchParams("erreur=Titre%20obligatoire"))).toBe(
      "Titre obligatoire",
    );
    expect(erreurEnvoi(new URLSearchParams("message=Cr%C3%A9%C3%A9e"))).toBeNull();
    expect(erreurEnvoi(new URLSearchParams("erreur=%20"))).toBeNull();
    expect(erreurEnvoi(null)).toBeNull();
  });
});

describe("schemaTache : mandat de la suite (TAC-02)", () => {
  it("accepte un mandat facultatif", () => {
    const id = "01937c2e-8f3a-7b4c-9d2e-1a2b3c4d5e6f";
    expect(schemaTache.parse({ titre: "Suite", mandatId: id }).mandatId).toBe(id);
    expect(schemaTache.parse({ titre: "Suite", mandatId: "" }).mandatId).toBeUndefined();
    expect(schemaTache.safeParse({ titre: "Suite", mandatId: "M-000123" }).success).toBe(false);
  });
});
