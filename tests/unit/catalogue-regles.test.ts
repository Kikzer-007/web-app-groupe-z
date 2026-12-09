import { describe, expect, it } from "vitest";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";
import { CATALOGUE_REGLES, definitionRegle } from "@/lib/regles/catalogue";
import { ENTITE_SOURCE_PAR_TYPE, TYPES_EVENEMENT } from "@/lib/regles/evenements";

/** Phase 3, étape 1 : cohérence du catalogue des règles de départ. */

describe("catalogue des règles", () => {
  it("a des codes uniques au format attendu par la base", () => {
    const codes = CATALOGUE_REGLES.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) {
      expect(code).toMatch(/^[a-z][a-z0-9_]{2,63}$/);
    }
  });

  it("couvre les douze règles du brief (dix-sept lignes, certaines à deux variantes ou deux cibles)", () => {
    expect(CATALOGUE_REGLES.length).toBe(17);
    const types = new Set(CATALOGUE_REGLES.map((r) => r.typeEvenement));
    for (const t of TYPES_EVENEMENT) {
      expect(types.has(t)).toBe(true);
    }
    expect(CATALOGUE_REGLES.filter((r) => r.typeEvenement === "materiel_facture")).toHaveLength(2);
  });

  it("part toujours de l'entité qui produit l'événement vers une autre entité", () => {
    for (const r of CATALOGUE_REGLES) {
      expect(r.entiteSource).toBe(ENTITE_SOURCE_PAR_TYPE[r.typeEvenement]);
      expect(r.entiteCible).not.toBe(r.entiteSource);
    }
  });

  it("propose des services qui existent dans le catalogue de l'entité cible", () => {
    for (const r of CATALOGUE_REGLES) {
      const service = r.parametres["service"];
      if (r.action === "opportunite") {
        expect(typeof service).toBe("string");
        const codes = SERVICES_PAR_ENTITE[r.entiteCible].map((s) => s.code);
        expect(codes).toContain(service);
      } else {
        expect(service).toBeUndefined();
      }
    }
  });

  it("retrouve une définition par code", () => {
    expect(definitionRegle("premier_salarie_assurances")?.entiteCible).toBe("courtage");
    expect(definitionRegle("inconnue")).toBeUndefined();
  });
});
