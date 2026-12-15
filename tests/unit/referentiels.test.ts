import { describe, expect, it } from "vitest";
import { CANTONS_PAR_LIBELLE, CODES_CANTONS } from "@/lib/referentiels/cantons";
import {
  formaterChf,
  schemaCorrespondance,
  schemaEquipe,
  schemaNiveau,
  schemaPrestation,
} from "@/lib/referentiels/schemas";

describe("référentiels : saisie", () => {
  it("catalogue : famille, description et périodicité facultatives", () => {
    const base = { code: "salaires", libelle: "Salaires", entite: "fiduciaire", unite: "heure" };
    expect(schemaPrestation.parse({ ...base, famille: "", periodicite: "" })).toMatchObject({
      famille: undefined,
      periodicite: undefined,
    });
    expect(
      schemaPrestation.parse({
        ...base,
        famille: " Salaires ",
        description: "Décomptes mensuels",
        periodicite: "mensuelle",
      }),
    ).toMatchObject({
      famille: "Salaires",
      description: "Décomptes mensuels",
      periodicite: "mensuelle",
    });
    expect(schemaPrestation.safeParse({ ...base, periodicite: "hebdo" }).success).toBe(false);
    expect(schemaPrestation.safeParse({ ...base, famille: "x".repeat(61) }).success).toBe(false);
  });

  it("correspondance : un service, des prestations cochées (éventuellement aucune)", () => {
    const id = "01a2562f-d9fb-74c9-89f6-aea4c861237e";
    expect(
      schemaCorrespondance.parse({
        entite: "fiduciaire",
        service: "fiscalite",
        prestationIds: [id],
      }),
    ).toMatchObject({ service: "fiscalite", prestationIds: [id] });
    expect(
      schemaCorrespondance.parse({ entite: "fiduciaire", service: "conseil", prestationIds: [] })
        .prestationIds,
    ).toEqual([]);
    expect(
      schemaCorrespondance.safeParse({
        entite: "fiduciaire",
        service: "Conseil",
        prestationIds: [],
      }).success,
    ).toBe(false);
  });

  it("une prestation accepte un tarif à la suisse", () => {
    const lu = schemaPrestation.parse({
      code: "bouclement",
      libelle: "Bouclement annuel",
      entite: "fiduciaire",
      unite: "heure",
      tarifHoraireVente: "1'142,50",
      ordre: "10",
    });
    expect(lu.tarifHoraireVente).toBe("1142.50");
    expect(lu.actif).toBe(false);
    expect(lu.ordre).toBe(10);
  });

  it("un tarif vide reste sans tarif, un tarif invalide est refusé", () => {
    const base = { code: "x_y", libelle: "Essai", entite: "courtage", unite: "forfait" };
    expect(schemaPrestation.parse({ ...base, tarifHoraireVente: "" }).tarifHoraireVente).toBe(
      undefined,
    );
    expect(schemaPrestation.safeParse({ ...base, tarifHoraireVente: "-3" }).success).toBe(false);
    expect(schemaPrestation.safeParse({ ...base, code: "Mauvais Code" }).success).toBe(false);
  });

  it("une équipe sans responsable est permise", () => {
    const lu = schemaEquipe.parse({
      entite: "courtage",
      libelle: "Équipe Lausanne",
      responsableId: "",
      actif: "on",
    });
    expect(lu).toEqual({ entite: "courtage", libelle: "Équipe Lausanne", actif: true });
  });

  it("un niveau exige un rang entier positif", () => {
    expect(schemaNiveau.safeParse({ code: "expert", libelle: "Expert", rang: "5" }).success).toBe(
      true,
    );
    expect(schemaNiveau.safeParse({ code: "expert", libelle: "Expert", rang: "-1" }).success).toBe(
      false,
    );
  });

  it("montants et cantons", () => {
    expect(formaterChf("1142.5")).toBe("CHF 1'142.50");
    expect(formaterChf(null)).toBe("—");
    expect(CODES_CANTONS).toHaveLength(26);
    expect(CANTONS_PAR_LIBELLE[0]?.libelle).toBe("Appenzell Rhodes-Extérieures");
  });
});
