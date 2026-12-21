import { describe, expect, it } from "vitest";
import {
  codeDepuisLibelle,
  ETAPES_DEFAUT,
  etapesDe,
  libelleCommun,
  montantPondere,
  regrouperEtapes,
  schemaEtapes,
} from "@/lib/crm/regles";

const saisie = (surcharges: Record<string, string> = {}) => ({
  entite: "courtage",
  libelle_detectee: "Piste",
  libelle_proposee: "Proposée",
  libelle_offre_en_cours: "Offre",
  libelle_signee: "Signée",
  libelle_perdue: "Perdue",
  probabilite_detectee: "10",
  probabilite_proposee: "30",
  probabilite_offre_en_cours: "60",
  ...surcharges,
});

describe("référentiels du pipeline", () => {
  it("par défaut 10/30/60/100/0 ; une entité réglée garde ses valeurs", () => {
    expect(Object.values(ETAPES_DEFAUT).map((e) => e.probabilite)).toEqual([10, 30, 60, 100, 0]);
    const etapes = regrouperEtapes([
      { entite: "courtage", statut: "detectee", libelle: "Piste", probabilite: 5 },
    ]);
    expect(etapesDe(etapes, "courtage").detectee).toEqual({ libelle: "Piste", probabilite: 5 });
    expect(etapesDe(etapes, "courtage").signee).toEqual(ETAPES_DEFAUT.signee);
    expect(etapesDe(etapes, "fiduciaire")).toEqual(ETAPES_DEFAUT);
  });

  it("le libellé commun : celui des entités affichées s'il est le même, sinon le libellé d'origine", () => {
    const etapes = regrouperEtapes([
      { entite: "courtage", statut: "detectee", libelle: "Piste", probabilite: 10 },
    ]);
    expect(libelleCommun(etapes, ["courtage"], "detectee")).toBe("Piste");
    expect(libelleCommun(etapes, ["courtage", "fiduciaire"], "detectee")).toBe(
      ETAPES_DEFAUT.detectee.libelle,
    );
  });

  it("montant pondéré au centime ; sans montant, zéro", () => {
    expect(montantPondere(1000, 30)).toBe(300);
    expect(montantPondere(333.33, 10)).toBe(33.33);
    expect(montantPondere(null, 60)).toBe(0);
  });

  it("les étapes : signée 100 et perdue 0 imposées ; probabilités croissantes", () => {
    const lu = schemaEtapes.parse(saisie({ probabilite_signee: "50" }));
    expect(lu.etapes.map((e) => e.probabilite)).toEqual([10, 30, 60, 100, 0]);
    expect(schemaEtapes.safeParse(saisie({ probabilite_proposee: "70" })).success).toBe(false);
    expect(schemaEtapes.safeParse(saisie({ libelle_signee: " " })).success).toBe(false);
    expect(schemaEtapes.safeParse(saisie({ probabilite_detectee: "120" })).success).toBe(false);
  });

  it("le code technique se tire du libellé", () => {
    expect(codeDepuisLibelle("Salon ou événement")).toBe("salon_ou_evenement");
    expect(codeDepuisLibelle("  ")).toBe("valeur");
  });
});
