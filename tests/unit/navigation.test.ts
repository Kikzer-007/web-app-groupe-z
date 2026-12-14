import { describe, expect, it } from "vitest";
import { construireMenu } from "@/components/layout/navigation";

const libelles = (sections: ReturnType<typeof construireMenu>) =>
  sections.flatMap((s) => s.elements.map((e) => e.libelle));

describe("construireMenu", () => {
  it("un courtier voit l'accueil et le courtage seulement", () => {
    expect(
      libelles(construireMenu({ actif: true, role: "courtier", entites: ["courtage"] })),
    ).toEqual(["Accueil", "Clients", "Mes tâches", "Pipeline", "Échéances", "Courtage"]);
  });
  it("un fiduciaire voit en plus la file de validation", () => {
    expect(
      libelles(construireMenu({ actif: true, role: "fiduciaire", entites: ["fiduciaire"] })),
    ).toEqual([
      "Accueil",
      "Clients",
      "Mes tâches",
      "Pipeline",
      "Échéances",
      "Validation",
      "Fiduciaire",
    ]);
  });
  it("un informaticien voit l'informatique", () => {
    expect(
      libelles(construireMenu({ actif: true, role: "informaticien", entites: ["informatique"] })),
    ).toEqual(["Accueil", "Clients", "Mes tâches", "Pipeline", "Échéances", "Informatique"]);
  });
  it("la direction voit les trois entités, le journal, les règles et les pièces, pas l'administration", () => {
    expect(
      libelles(
        construireMenu({
          actif: true,
          role: "direction",
          entites: ["courtage", "fiduciaire", "informatique"],
        }),
      ),
    ).toEqual([
      "Accueil",
      "Clients",
      "Mes tâches",
      "Pipeline",
      "Échéances",
      "Courtage",
      "Fiduciaire",
      "Informatique",
      "Journal d'audit",
      "Règles d'automatisation",
      "Pièces du dossier permanent",
    ]);
  });
  it("l'administrateur voit le journal et l'administration, aucune entité", () => {
    expect(libelles(construireMenu({ actif: true, role: "administrateur", entites: [] }))).toEqual([
      "Accueil",
      "Journal d'audit",
      "Administration",
      "Accès du groupe",
    ]);
  });
  it("un compte inactif ne voit que l'accueil", () => {
    expect(
      libelles(construireMenu({ actif: false, role: "direction", entites: ["courtage"] })),
    ).toEqual(["Accueil"]);
  });
});
