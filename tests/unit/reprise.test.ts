import { describe, expect, it } from "vitest";
import {
  CORRESPONDANCE_FICTIVE,
  deciderReprise,
  type RelationAReprendre,
  type Ressources,
} from "@/lib/mandats/reprise";

const REPRISE = new Date("2027-01-01T00:00:00Z");
const ressources: Ressources = {
  entiteId: "fid",
  responsableDefautId: "defaut",
  prestations: new Map([
    ["comptabilite", "p-compta"],
    ["salaires", "p-salaires"],
  ]),
  eligibles: new Set(["ana", "leo", "defaut"]),
  noms: new Map([
    ["ana", "Ana Test"],
    ["leo", "Léo Essai"],
    ["ex", "Ex Collègue"],
    ["defaut", "Dora Défaut"],
  ]),
};
const relation = (r: Partial<RelationAReprendre> = {}): RelationAReprendre => ({
  clientId: "c1",
  numeroGroupe: "Z-000001",
  nom: "Atelier Fictif SA",
  statut: "actif",
  depuis: new Date("2024-03-01T00:00:00Z"),
  services: ["comptabilite"],
  dejaUnMandat: false,
  affectations: [{ utilisateurId: "ana", role: "conseiller_principal" }],
  taches: 2,
  echeances: 1,
  ...r,
});

describe("reprise des mandats", () => {
  it("client actif : mandat actif depuis la relation, équipe et prestations reprises", () => {
    const { mandat, aRevoir } = deciderReprise(
      relation({
        services: ["comptabilite", "salaires"],
        affectations: [
          { utilisateurId: "ana", role: "conseiller_principal" },
          { utilisateurId: "leo", role: "gestionnaire" },
        ],
      }),
      ressources,
      CORRESPONDANCE_FICTIVE,
      REPRISE,
    );
    expect(aRevoir).toEqual([]);
    expect(mandat).toMatchObject({
      statut: "actif",
      debut: new Date("2024-03-01T00:00:00Z"),
      responsableId: "ana",
      membres: [
        { utilisateurId: "ana", role: "responsable" },
        { utilisateurId: "leo", role: "gestionnaire" },
      ],
      prestationIds: ["p-compta", "p-salaires"],
    });
  });

  it("souhaité : en préparation ; terminé ou déjà repris : rien", () => {
    expect(
      deciderReprise(relation({ statut: "souhaite" }), ressources, CORRESPONDANCE_FICTIVE, REPRISE)
        .mandat,
    ).toMatchObject({ statut: "en_preparation", debut: null });
    expect(
      deciderReprise(relation({ statut: "termine" }), ressources, CORRESPONDANCE_FICTIVE, REPRISE)
        .mandat,
    ).toBeNull();
    expect(
      deciderReprise(relation({ dejaUnMandat: true }), ressources, CORRESPONDANCE_FICTIVE, REPRISE)
        .mandat,
    ).toBeNull();
  });

  it("services sans correspondance ou prestation absente : signalés, jamais inventés", () => {
    const { mandat, aRevoir } = deciderReprise(
      relation({ services: ["comptabilite", "fiscalite", "astrologie"] }),
      ressources,
      CORRESPONDANCE_FICTIVE,
      REPRISE,
    );
    expect(mandat?.prestationIds).toEqual(["p-compta"]);
    expect(aRevoir).toEqual([
      "prestation « declaration_pp » absente du référentiel (service « fiscalite »)",
      "service « astrologie » sans correspondance : non repris",
    ]);
  });

  it("sans conseiller principal : responsable par défaut, signalé ; sinon en préparation", () => {
    const sansPrincipal = relation({
      affectations: [
        { utilisateurId: "leo", role: "conseiller" },
        { utilisateurId: "ex", role: "conseiller_principal" },
      ],
      depuis: null,
    });
    const { mandat, aRevoir } = deciderReprise(
      sansPrincipal,
      ressources,
      CORRESPONDANCE_FICTIVE,
      REPRISE,
    );
    expect(mandat).toMatchObject({ statut: "actif", responsableId: "defaut", debut: REPRISE });
    expect(mandat?.membres).toContainEqual({ utilisateurId: "leo", role: "collaborateur" });
    expect(aRevoir).toEqual([
      "Ex Collègue non repris (inactif ou sans accès à l'entité) : son affectation sera retirée",
      "sans conseiller principal : responsable par défaut de l'entité (Dora Défaut)",
    ]);

    const sansDefaut = deciderReprise(
      sansPrincipal,
      { ...ressources, responsableDefautId: null },
      CORRESPONDANCE_FICTIVE,
      REPRISE,
    );
    expect(sansDefaut.mandat).toMatchObject({ statut: "en_preparation", responsableId: null });
    expect(sansDefaut.aRevoir).toContain(
      "sans responsable possible : mandat laissé en préparation",
    );
  });
});
