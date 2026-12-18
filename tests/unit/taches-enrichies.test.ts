import { describe, expect, it } from "vitest";
import {
  ajouterJoursOuvrables,
  commentaireModifiable,
  dureeEnHeures,
  estEchue,
  formaterDuree,
  joursDepuis,
  libelleTransition,
  lireDuree,
  schemaModificationTache,
  schemaTache,
  STATUTS_NON_CLOS,
  STATUTS_OUVERTS,
  transitionTacheAutorisee,
  transitionsDepuis,
} from "@/lib/taches/regles";

/** FMS lot 2, étape 2.1 : statuts, durées, jours ouvrables, commentaires. */

const id = "0193b7c0-0000-7000-8000-000000000001";
const hier = new Date("2026-12-17T00:00:00Z");
const aujourdhui = new Date("2026-12-18T00:00:00Z");

describe("tâches enrichies : statuts", () => {
  it("« en attente » n'est jamais une cible manuelle ; une tâche bloquée ne peut qu'être annulée", () => {
    for (const de of ["a_faire", "en_cours", "attente_client", "terminee", "annulee"] as const) {
      expect(transitionTacheAutorisee(de, "en_attente")).toBe(false);
    }
    expect(transitionsDepuis("en_attente")).toEqual(["annulee"]);
  });

  it("l'attente du client se pose depuis une tâche ouverte et se reprend", () => {
    expect(transitionTacheAutorisee("a_faire", "attente_client")).toBe(true);
    expect(transitionTacheAutorisee("en_cours", "attente_client")).toBe(true);
    expect(transitionTacheAutorisee("attente_client", "en_cours")).toBe(true);
    expect(transitionTacheAutorisee("terminee", "attente_client")).toBe(false);
    expect(libelleTransition("attente_client", "en_cours")).toBe("Reprendre");
    expect(libelleTransition("a_faire", "en_cours")).toBe("Commencer");
    expect(libelleTransition("terminee", "a_faire")).toBe("Réouvrir");
    expect(libelleTransition("en_cours", "a_faire")).toBe("Remettre à faire");
  });

  it("Mes tâches garde l'attente du client mais pas les tâches bloquées", () => {
    expect(STATUTS_OUVERTS).toContain("attente_client");
    expect(STATUTS_OUVERTS).not.toContain("en_attente");
    expect(STATUTS_NON_CLOS).toContain("en_attente");
  });

  it("ni l'attente du client ni une tâche bloquée ne comptent dans le retard", () => {
    const base = { echeance: hier, priorite: "normale" as const, createdAt: hier };
    expect(estEchue({ ...base, statut: "a_faire" }, aujourdhui)).toBe(true);
    expect(estEchue({ ...base, statut: "attente_client" }, aujourdhui)).toBe(false);
    expect(estEchue({ ...base, statut: "en_attente" }, aujourdhui)).toBe(false);
  });

  it("compte les jours d'attente, jamais négatifs", () => {
    expect(joursDepuis(new Date("2026-12-11T00:00:00Z"), aujourdhui)).toBe(7);
    expect(joursDepuis(aujourdhui, hier)).toBe(0);
  });
});

describe("tâches enrichies : durées et jours ouvrables", () => {
  it("lit une durée au quart d'heure", () => {
    expect(lireDuree("1,5")).toBe(90);
    expect(lireDuree("1.25")).toBe(75);
    expect(lireDuree("2")).toBe(120);
    expect(lireDuree("1:30")).toBe(90);
    expect(lireDuree("1 h 45")).toBe(105);
    expect(lireDuree("2h")).toBe(120);
    expect(lireDuree("45 min")).toBe(45);
    expect(lireDuree("0,25")).toBe(15);
  });

  it("refuse une durée hors quart d'heure, nulle ou illisible", () => {
    expect(lireDuree("1,1")).toBeNull();
    expect(lireDuree("10 min")).toBeNull();
    expect(lireDuree("0")).toBeNull();
    expect(lireDuree("1:75")).toBeNull();
    expect(lireDuree("beaucoup")).toBeNull();
    expect(lireDuree("-1")).toBeNull();
  });

  it("formate une durée", () => {
    expect(formaterDuree(90)).toBe("1 h 30");
    expect(formaterDuree(45)).toBe("45 min");
    expect(formaterDuree(120)).toBe("2 h");
    expect(formaterDuree(65 * 60 + 15)).toBe("65 h 15");
    expect(dureeEnHeures(90)).toBe("1,5");
  });

  it("ajoute des jours ouvrables en sautant le week-end", () => {
    // Vendredi 18.12.2026 + 1 → lundi 21.12 ; + 5 → vendredi 25.12.
    expect(ajouterJoursOuvrables(aujourdhui, 1).toISOString().slice(0, 10)).toBe("2026-12-21");
    expect(ajouterJoursOuvrables(aujourdhui, 5).toISOString().slice(0, 10)).toBe("2026-12-25");
    expect(ajouterJoursOuvrables(aujourdhui, 0).toISOString().slice(0, 10)).toBe("2026-12-18");
    // Samedi + 1 → lundi.
    const samedi = new Date("2026-12-19T00:00:00Z");
    expect(ajouterJoursOuvrables(samedi, 1).toISOString().slice(0, 10)).toBe("2026-12-21");
  });
});

describe("tâches enrichies : saisies", () => {
  it("la création accepte une durée prévue", () => {
    const lu = schemaTache.parse({ titre: "Bouclement", dureePrevue: "2,5" });
    expect(lu.dureePrevue).toBe(150);
    expect(schemaTache.safeParse({ titre: "x", dureePrevue: "1,1" }).success).toBe(false);
  });

  it("la modification exige un responsable et borne le délai au déblocage", () => {
    const base = { tacheId: id, titre: "T", priorite: "normale", responsableId: id };
    expect(schemaModificationTache.parse({ ...base, delaiDeblocage: "5" }).delaiDeblocage).toBe(5);
    expect(schemaModificationTache.parse({ ...base, delaiDeblocage: "" }).delaiDeblocage).toBe(
      undefined,
    );
    expect(schemaModificationTache.safeParse({ ...base, delaiDeblocage: "400" }).success).toBe(
      false,
    );
    expect(schemaModificationTache.safeParse({ ...base, responsableId: "" }).success).toBe(false);
  });

  it("un commentaire n'est modifiable que par son auteur, pendant 15 minutes", () => {
    const cree = new Date("2026-12-18T10:00:00Z");
    const c = { auteurId: "moi", createdAt: cree };
    expect(commentaireModifiable(c, "moi", new Date("2026-12-18T10:14:00Z"))).toBe(true);
    expect(commentaireModifiable(c, "moi", new Date("2026-12-18T10:16:00Z"))).toBe(false);
    expect(commentaireModifiable(c, "autre", new Date("2026-12-18T10:01:00Z"))).toBe(false);
  });
});
