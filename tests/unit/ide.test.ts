import { describe, expect, it } from "vitest";
import { chiffreControleIde, fabriquerIde, ideValide, normaliserIde } from "@/lib/clients/ide";

describe("IDE (UID suisse)", () => {
  // CHE-105.805.649 : exemple publié par l'OFS pour l'algorithme de contrôle.
  it("valide un IDE connu sous ses différentes écritures", () => {
    for (const forme of ["CHE-105.805.649", "CHE105805649", "che 105 805 649", "105805649"]) {
      expect(ideValide(forme)).toBe(true);
      expect(normaliserIde(forme)).toBe("CHE-105.805.649");
    }
  });
  it("refuse un mauvais chiffre de contrôle, une longueur fausse ou du texte", () => {
    expect(ideValide("CHE-105.805.648")).toBe(false);
    expect(ideValide("CHE-105.805.64")).toBe(false);
    expect(ideValide("CHE-105.805.6490")).toBe(false);
    expect(ideValide("")).toBe(false);
    expect(normaliserIde("CHE-105.805.648")).toBeNull();
  });
  it("calcule le chiffre de contrôle et signale les combinaisons impossibles", () => {
    expect(chiffreControleIde("10580564")).toBe(9);
    expect(chiffreControleIde("1058056")).toBeNull();
    // Un reste de 1 donne 10 : aucun IDE ne peut porter ces huit chiffres.
    const impossibles = Array.from({ length: 100000 }, (_, i) => String(i).padStart(8, "0")).filter(
      (h) => chiffreControleIde(h) === null,
    );
    expect(impossibles.length).toBeGreaterThan(0);
    for (const h of impossibles.slice(0, 5)) expect(fabriquerIde(h)).toBeNull();
  });
  it("fabrique des IDE valides pour les données fictives", () => {
    const ide = fabriquerIde("10580564");
    expect(ide).toBe("CHE-105.805.649");
    expect(ideValide(fabriquerIde("12345678") ?? "")).toBe(true);
  });
});
