import { describe, expect, it } from "vitest";
import { lireCorpsEvenements } from "@/lib/regles/api";

/** Phase 3, étape 2 : lecture du corps de POST /api/integration/evenements. */

const VALIDE = {
  type: "salarie_entree",
  client: { numeroGroupe: "Z-000123" },
  source: "abacus",
  cleExterne: "paie:2026-11:0042",
  donnees: { nom: "Anna Exemple", dateEntree: "20.11.2026", nombreSalariesApres: "1" },
  survenuLe: "2026-11-20",
};

describe("corps de l'API événements", () => {
  it("accepte un événement seul ou une liste, et normalise les données selon le type", () => {
    const seul = lireCorpsEvenements(VALIDE);
    expect(seul.ok).toBe(true);
    if (!seul.ok) return;
    expect(seul.evenements).toHaveLength(1);
    expect(seul.evenements[0]?.donnees).toEqual({
      nom: "Anna Exemple",
      dateEntree: "2026-11-20",
      nombreSalariesApres: 1,
    });
    expect(seul.evenements[0]?.survenuLe?.toISOString()).toBe("2026-11-20T00:00:00.000Z");
    const liste = lireCorpsEvenements([
      VALIDE,
      {
        ...VALIDE,
        cleExterne: "paie:2026-11:0043",
        client: { systeme: "abacus", identifiant: "C-77" },
      },
    ]);
    expect(liste.ok && liste.evenements).toHaveLength(2);
  });

  it("refuse une structure invalide avec le chemin fautif", () => {
    const r = lireCorpsEvenements({ ...VALIDE, source: "saisie", client: { numeroGroupe: "123" } });
    expect(r).toMatchObject({ ok: false, erreur: "corps_invalide" });
    expect(r.ok === false && Object.keys(r.details ?? {})).toEqual(
      expect.arrayContaining(["source"]),
    );
    expect(lireCorpsEvenements([]).ok).toBe(false);
    expect(lireCorpsEvenements(null).ok).toBe(false);
  });

  it("refuse des données qui ne respectent pas le schéma du type, par événement", () => {
    const r = lireCorpsEvenements([VALIDE, { ...VALIDE, cleExterne: "x", donnees: { nom: "" } }]);
    expect(r).toMatchObject({ ok: false, erreur: "donnees_invalides" });
    expect(r.ok === false && r.details).toHaveProperty("1.donnees.nom");
    expect(r.ok === false && r.details).toHaveProperty("1.donnees.dateEntree");
  });

  it("refuse deux fois la même clé externe dans un envoi", () => {
    const r = lireCorpsEvenements([VALIDE, VALIDE]);
    expect(r).toMatchObject({ ok: false, erreur: "cle_externe_dupliquee" });
  });
});
