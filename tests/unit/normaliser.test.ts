import { describe, expect, it } from "vitest";
import {
  nomAffichage,
  normaliserEmail,
  normaliserTelephone,
  normaliserTexte,
} from "@/lib/clients/normaliser";
import { servicesValides, SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";

describe("normalisation", () => {
  it("retire accents, casse, ponctuation et espaces multiples", () => {
    expect(normaliserTexte("  Müller-Gilliéron,  Élodie ")).toBe("muller gillieron elodie");
    expect(normaliserTexte("Boulangerie Fictive SA")).toBe("boulangerie fictive sa");
  });
  it("met l'e-mail en minuscules sans espaces", () => {
    expect(normaliserEmail("  Claire.Courtier@Groupe-Z.test ")).toBe(
      "claire.courtier@groupe-z.test",
    );
  });
  it("ramène les téléphones suisses au format international", () => {
    expect(normaliserTelephone("022 123 45 67")).toBe("+41221234567");
    expect(normaliserTelephone("0041 22 123 45 67")).toBe("+41221234567");
    expect(normaliserTelephone("+41 79 123 45 67")).toBe("+41791234567");
    expect(normaliserTelephone("+33 6 12 34 56 78")).toBe("+33612345678");
  });
  it("compose le nom d'affichage selon le type", () => {
    expect(nomAffichage({ type: "societe", raisonSociale: " Fictive SA " })).toBe("Fictive SA");
    expect(nomAffichage({ type: "personne", prenom: "Claire", nomFamille: "Courtier" })).toBe(
      "Claire Courtier",
    );
    expect(nomAffichage({ type: "personne", nomFamille: "Courtier" })).toBe("Courtier");
  });
});

describe("services par entité", () => {
  it("accepte les codes connus d'une entité et refuse ceux d'une autre", () => {
    expect(servicesValides("courtage", ["assurances_personnes", "hypotheques"])).toBe(true);
    expect(servicesValides("courtage", ["comptabilite"])).toBe(false);
    expect(servicesValides("fiduciaire", [])).toBe(true);
  });
  it("a des codes uniques toutes entités confondues", () => {
    const codes = Object.values(SERVICES_PAR_ENTITE).flatMap((l) => l.map((s) => s.code));
    expect(new Set(codes).size).toBe(codes.length);
  });
});
