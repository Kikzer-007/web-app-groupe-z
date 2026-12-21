import { describe, expect, it } from "vitest";
import { classer, libelleDisponibilite, type Candidat } from "@/lib/affectation/regles";

const c = (
  nom: string,
  memeEquipe: boolean,
  rang: number | null,
  libreMinutes: number | null,
  avecCapacite = true,
): Candidat => ({
  utilisateurId: nom,
  prenom: "Test",
  nom,
  equipe: null,
  memeEquipe,
  niveau: rang === null ? null : { rang, libelle: `Niveau ${rang}`, prestation: "Tenue" },
  libreMinutes,
  avecCapacite,
});

describe("aide à l'affectation", () => {
  it("équipe d'abord, puis niveau, puis heures libres (L4-6)", () => {
    const tries = classer([
      c("Expert-libre", false, 4, 6000),
      c("Equipe-faible", true, 1, 600),
      c("Equipe-forte-chargee", true, 3, 60),
      c("Equipe-forte-libre", true, 3, 3000),
      c("Absent", true, 3, 0, false),
    ]).map((x) => x.nom);
    expect(tries).toEqual([
      "Equipe-forte-libre",
      "Equipe-forte-chargee",
      "Absent",
      "Equipe-faible",
      "Expert-libre",
    ]);
  });
  it("disponibilité : heures libres, complet, indisponible, inconnue", () => {
    expect(libelleDisponibilite({ libreMinutes: 1920, avecCapacite: true })).toBe(
      "32 h libres sur 4 semaines",
    );
    expect(libelleDisponibilite({ libreMinutes: 0, avecCapacite: true })).toBe(
      "Complet sur 4 semaines",
    );
    expect(libelleDisponibilite({ libreMinutes: 0, avecCapacite: false })).toBe(
      "Indisponible sur 4 semaines",
    );
    expect(libelleDisponibilite({ libreMinutes: null, avecCapacite: true })).toBeNull();
  });
});
