import { describe, expect, it } from "vitest";
import {
  LIMITE_DERNIERS_CLIENTS,
  ordonnerDerniersClients,
  phraseResume,
  resumerTaches,
} from "@/lib/accueil/regles";

const d = (iso: string) => new Date(iso);

describe("ordonnerDerniersClients", () => {
  const clients = [
    { id: "a", statut: "actif" },
    { id: "b", statut: "prospect" },
    { id: "e", statut: "efface" },
  ];

  it("ordonne par dernière lecture, la plus récente d'abord", () => {
    const resultat = ordonnerDerniersClients(
      [
        { clientId: "a", derniereLecture: d("2026-12-01T10:00:00Z") },
        { clientId: "b", derniereLecture: d("2026-12-02T10:00:00Z") },
      ],
      clients,
    );
    expect(resultat.map((c) => c.id)).toEqual(["b", "a"]);
  });

  it("ignore les doublons, les fiches effacées et celles que la base ne retourne plus", () => {
    const resultat = ordonnerDerniersClients(
      [
        { clientId: "a", derniereLecture: d("2026-12-03T10:00:00Z") },
        { clientId: "a", derniereLecture: d("2026-12-01T10:00:00Z") },
        { clientId: "e", derniereLecture: d("2026-12-04T10:00:00Z") },
        { clientId: "inconnu", derniereLecture: d("2026-12-05T10:00:00Z") },
        { clientId: "b", derniereLecture: d("2026-11-30T10:00:00Z") },
      ],
      clients,
    );
    expect(resultat.map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("s'arrête à la limite (8 par défaut)", () => {
    const beaucoup = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, statut: "actif" }));
    const lectures = beaucoup.map((c, i) => ({
      clientId: c.id,
      derniereLecture: d(`2026-12-${String(i + 1).padStart(2, "0")}T10:00:00Z`),
    }));
    const resultat = ordonnerDerniersClients(lectures, beaucoup);
    expect(resultat).toHaveLength(LIMITE_DERNIERS_CLIENTS);
    expect(resultat[0]?.id).toBe("c19");
    expect(ordonnerDerniersClients(lectures, beaucoup, 3)).toHaveLength(3);
  });
});

describe("resumerTaches et phraseResume", () => {
  const aujourdhui = d("2026-12-09T00:00:00Z");
  const base = { statut: "a_faire" as const, createdAt: d("2026-12-01T00:00:00Z") };

  it("compte les ouvertes, les échues et les hautes", () => {
    const resume = resumerTaches(
      [
        { ...base, priorite: "normale", echeance: d("2026-12-01T00:00:00Z") },
        { ...base, priorite: "haute", echeance: d("2026-12-20T00:00:00Z") },
        { ...base, priorite: "basse", echeance: null },
      ],
      aujourdhui,
    );
    expect(resume).toEqual({ ouvertes: 3, echues: 1, hautes: 1 });
  });

  it("accorde la phrase en français", () => {
    expect(phraseResume({ ouvertes: 0, echues: 0, hautes: 0 })).toBe("Aucune tâche ouverte.");
    expect(phraseResume({ ouvertes: 1, echues: 0, hautes: 0 })).toBe("1 tâche ouverte.");
    expect(phraseResume({ ouvertes: 3, echues: 1, hautes: 0 })).toBe(
      "3 tâches ouvertes, dont 1 échue.",
    );
    expect(phraseResume({ ouvertes: 4, echues: 2, hautes: 1 })).toBe(
      "4 tâches ouvertes, dont 2 échues.",
    );
  });
});
