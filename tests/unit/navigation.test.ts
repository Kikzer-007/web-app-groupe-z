import { describe, expect, it } from "vitest";
import { construireMenu } from "@/components/layout/navigation";
import { acteurDeDepart } from "@/lib/authz/decider";

const libelles = (sections: ReturnType<typeof construireMenu>) =>
  sections.flatMap((s) => s.elements.map((e) => e.libelle));

describe("construireMenu", () => {
  it("un courtier voit l'accueil et le courtage seulement", () => {
    expect(libelles(construireMenu(acteurDeDepart("courtier", ["courtage"])))).toEqual([
      "Accueil",
      "Clients",
      "Mes tâches",
      "Demandes",
      "Pipeline",
      "Prospects",
      "Offres",
      "Échéances",
      "Collaborateurs",
      "Courtage",
    ]);
  });
  it("un fiduciaire voit en plus la file de validation", () => {
    expect(libelles(construireMenu(acteurDeDepart("fiduciaire", ["fiduciaire"])))).toEqual([
      "Accueil",
      "Clients",
      "Mandats",
      "Avancement",
      "Mes tâches",
      "Demandes",
      "Ma semaine",
      "Pipeline",
      "Prospects",
      "Offres",
      "Échéances",
      "Validation",
      "Collaborateurs",
      "Fiduciaire",
    ]);
  });
  it("un informaticien voit l'informatique", () => {
    expect(libelles(construireMenu(acteurDeDepart("informaticien", ["informatique"])))).toEqual([
      "Accueil",
      "Clients",
      "Mes tâches",
      "Demandes",
      "Pipeline",
      "Prospects",
      "Offres",
      "Échéances",
      "Collaborateurs",
      "Informatique",
    ]);
  });
  it("la direction voit les trois entités, le journal, les règles et les pièces, pas l'administration", () => {
    expect(
      libelles(
        construireMenu(acteurDeDepart("direction", ["courtage", "fiduciaire", "informatique"])),
      ),
    ).toEqual([
      "Accueil",
      "Clients",
      "Mandats",
      "Avancement",
      "Mes tâches",
      "Demandes",
      "Ma semaine",
      "Pipeline",
      "Prospects",
      "Offres",
      "Indicateurs commerciaux",
      "Échéances",
      "Collaborateurs",
      "Capacité",
      "Courtage",
      "Fiduciaire",
      "Informatique",
      "Cockpit",
      "Qualité",
      "Journal d'audit",
      "Règles d'automatisation",
      "Pièces du dossier permanent",
      "Référentiels",
      "Jours fériés",
      "Modèles de processus",
      "Listes de contrôle",
      "Catégories de demandes",
      "Paramètres commerciaux",
      "Finances internes",
    ]);
  });
  it("l'administrateur voit le journal et l'administration, aucune entité", () => {
    expect(libelles(construireMenu(acteurDeDepart("administrateur", [])))).toEqual([
      "Accueil",
      "Collaborateurs",
      "Journal d'audit",
      "Administration",
      "Accès du groupe",
    ]);
  });
  it("un compte inactif ne voit que l'accueil", () => {
    expect(
      libelles(construireMenu(acteurDeDepart("direction", ["courtage"], { actif: false }))),
    ).toEqual(["Accueil"]);
  });
});
