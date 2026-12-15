import { describe, expect, it } from "vitest";
import { CANTONS_PAR_LIBELLE, CODES_CANTONS } from "@/lib/referentiels/cantons";
import {
  formaterChf,
  schemaEquipe,
  schemaNiveau,
  schemaPrestation,
} from "@/lib/referentiels/schemas";

describe("référentiels : saisie", () => {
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
