import { describe, expect, it } from "vitest";
import {
  ageEnJours,
  COLONNES_PIPELINE,
  libelleService,
  optionsServices,
  schemaChangementStatut,
  schemaFiltres,
  schemaOpportunite,
  schemaRetour,
  STATUTS_OPPORTUNITE,
  transitionAutorisee,
  transitionsDepuis,
} from "@/lib/opportunites/regles";

/** Phase 3, étape 4 : transitions du pipeline et saisies. */

describe("transitions d'opportunité", () => {
  it("suit le parcours détectée → proposée → offre en cours → signée", () => {
    expect(transitionAutorisee("detectee", "proposee")).toBe(true);
    expect(transitionAutorisee("proposee", "offre_en_cours")).toBe(true);
    expect(transitionAutorisee("offre_en_cours", "signee")).toBe(true);
    expect(transitionAutorisee("detectee", "signee")).toBe(false);
    expect(transitionAutorisee("detectee", "offre_en_cours")).toBe(false);
  });
  it("permet un retour d'une étape et la perte depuis tout statut ouvert", () => {
    expect(transitionAutorisee("proposee", "detectee")).toBe(true);
    expect(transitionAutorisee("offre_en_cours", "proposee")).toBe(true);
    for (const s of ["detectee", "proposee", "offre_en_cours"] as const) {
      expect(transitionAutorisee(s, "perdue")).toBe(true);
    }
  });
  it("une opportunité signée est figée ; une perdue ne peut qu'être rouverte", () => {
    expect(transitionsDepuis("signee")).toEqual([]);
    expect(transitionsDepuis("perdue")).toEqual(["detectee"]);
    expect(transitionAutorisee("perdue", "signee")).toBe(false);
  });
  it("les colonnes sont les statuts ouverts et signée, sans perdue", () => {
    expect(COLONNES_PIPELINE).toEqual(["detectee", "proposee", "offre_en_cours", "signee"]);
    expect(STATUTS_OPPORTUNITE).toContain("perdue");
  });
});

describe("schemaOpportunite", () => {
  it("normalise le numéro groupe et éclate « entité:service »", () => {
    const lu = schemaOpportunite.parse({
      clientNumero: "z-12",
      service: "courtage:prevoyance_lpp",
      titre: "Prévoyance LPP",
      montantEstime: "1250.50",
      description: "",
    });
    expect(lu.clientNumero).toBe("Z-000012");
    expect(lu.entite).toBe("courtage");
    expect(lu.service).toBe("prevoyance_lpp");
    expect(lu.montantEstime).toBe(1250.5);
    expect(lu.description).toBeUndefined();
  });
  it("refuse un service hors catalogue et un titre trop court", () => {
    expect(
      schemaOpportunite.safeParse({ clientNumero: "Z-000001", service: "courtage:x", titre: "ok" })
        .success,
    ).toBe(false);
    expect(
      schemaOpportunite.safeParse({
        clientNumero: "Z-000001",
        service: "fiduciaire:salaires",
        titre: "ab",
      }).success,
    ).toBe(false);
  });
  it("propose tous les services du catalogue avec leur libellé", () => {
    const options = optionsServices();
    expect(options.some((o) => o.valeur === "informatique:securite")).toBe(true);
    expect(libelleService("fiduciaire", "comptabilite")).toBe("Comptabilité");
    expect(libelleService("fiduciaire", "inconnu")).toBe("inconnu");
  });
});

describe("schemaChangementStatut", () => {
  const id = "019392d0-0000-7000-8000-000000000001";
  it("exige un motif pour « perdue » et lit la case « ajouter le service »", () => {
    expect(schemaChangementStatut.safeParse({ opportuniteId: id, statut: "perdue" }).success).toBe(
      false,
    );
    // Étape 5.4 : le motif vient du référentiel ; le texte n'est qu'une précision.
    expect(
      schemaChangementStatut.safeParse({
        opportuniteId: id,
        statut: "perdue",
        motifPerte: "Trop cher",
      }).success,
    ).toBe(false);
    const perdue = schemaChangementStatut.parse({
      opportuniteId: id,
      statut: "perdue",
      motifPerteId: id,
      motifPerte: "Trop cher",
    });
    expect(perdue.ajouterService).toBe(false);
    expect(perdue.motifPerteId).toBe(id);
    const signee = schemaChangementStatut.parse({
      opportuniteId: id,
      statut: "signee",
      ajouterService: "1",
    });
    expect(signee.ajouterService).toBe(true);
  });
  it("refuse un identifiant qui n'est pas un UUID", () => {
    expect(
      schemaChangementStatut.safeParse({ opportuniteId: "x", statut: "proposee" }).success,
    ).toBe(false);
  });
});

describe("filtres, retour et âge", () => {
  it("ignore une valeur de filtre inconnue plutôt que d'échouer", () => {
    expect(schemaFiltres.parse({ entite: "banque", origine: "regle" })).toEqual({
      entite: undefined,
      responsable: undefined,
      service: undefined,
      origine: "regle",
    });
  });
  it("ne retourne que vers un chemin relatif", () => {
    expect(schemaRetour.parse("/pipeline?entite=courtage")).toBe("/pipeline?entite=courtage");
    expect(schemaRetour.parse("https://ailleurs.example")).toBe("/pipeline");
    expect(schemaRetour.parse("//ailleurs.example")).toBe("/pipeline");
  });
  it("compte l'âge en jours entiers, jamais négatif", () => {
    const creation = new Date("2026-12-01T10:00:00Z");
    expect(ageEnJours(creation, new Date("2026-12-09T09:00:00Z"))).toBe(7);
    expect(ageEnJours(creation, new Date("2026-11-30T00:00:00Z"))).toBe(0);
  });
});
