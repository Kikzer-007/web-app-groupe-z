import { describe, expect, it } from "vitest";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";
import { PERTINENCE_MINIMALE, ponderations, SEUILS_NIVEAU } from "@/lib/potentiel/parametres";
import {
  calculerPotentiel,
  estPotentielEleve,
  LIBELLES_NIVEAU,
  type RelationEntite,
} from "@/lib/potentiel/score";

const tousLesServices = (entite: "courtage" | "fiduciaire" | "informatique") =>
  SERVICES_PAR_ENTITE[entite].map((s) => s.code);

describe("potentiel : pondérations", () => {
  it("couvre chaque service du catalogue pour une société et une personne", () => {
    for (const profil of [
      { type: "societe" as const, formeJuridique: null },
      { type: "personne" as const, formeJuridique: null },
    ]) {
      const table = ponderations(profil);
      for (const entite of ["courtage", "fiduciaire", "informatique"] as const) {
        for (const code of tousLesServices(entite)) {
          expect(table[`${entite}:${code}`], `${profil.type} ${entite}:${code}`).toBeDefined();
        }
      }
    }
  });

  it("affine la table société par forme juridique sans la modifier", () => {
    const base = ponderations({ type: "societe", formeJuridique: null });
    expect(base["fiduciaire:revision"]).toBe(0.5);
    expect(ponderations({ type: "societe", formeJuridique: "sa" })["fiduciaire:revision"]).toBe(1);
    expect(ponderations({ type: "societe", formeJuridique: "snc" })["fiduciaire:revision"]).toBe(0);
    const ei = ponderations({ type: "societe", formeJuridique: "entreprise_individuelle" });
    expect(ei["fiduciaire:salaires"]).toBe(0.5);
    expect(ei["courtage:assurances_choses"]).toBe(1);
    // La table de base n'est pas mutée par les ajustements.
    expect(ponderations({ type: "societe", formeJuridique: null })["fiduciaire:revision"]).toBe(
      0.5,
    );
  });

  it("ignore la forme juridique d'une personne physique", () => {
    const personne = ponderations({ type: "personne", formeJuridique: "sa" });
    expect(personne["fiduciaire:comptabilite"]).toBe(0);
    expect(personne["courtage:hypotheques"]).toBe(1);
    expect(personne["fiduciaire:revision"]).toBe(0);
  });
});

describe("potentiel : score d'un client", () => {
  const sa = { type: "societe" as const, formeJuridique: "sa" as const };

  it("compte les services pertinents d'une SA sans aucun service actif", () => {
    const p = calculerPotentiel(sa, []);
    expect(p.detenus).toEqual([]);
    // 3 courtage (hypothèques exclues) + 5 fiduciaire + 4 informatique (développement exclu).
    expect(p.score).toEqual({ detenus: 0, pertinents: 12 });
    expect(p.manquants).toHaveLength(12);
    expect(p.manquants.every((m) => m.pertinence >= PERTINENCE_MINIMALE)).toBe(true);
    expect(p.niveau).toBe("eleve");
    expect(p.libelle).toBe("Potentiel groupe : 0 / 12");
    expect(LIBELLES_NIVEAU[p.niveau]).toBe("Potentiel élevé");
  });

  it("ne retient que les relations actives et trie les manquants par pertinence", () => {
    const relations: RelationEntite[] = [
      { entite: "courtage", statut: "actif", services: ["assurances_choses", "hypotheques"] },
      { entite: "fiduciaire", statut: "termine", services: ["comptabilite"] },
      { entite: "informatique", statut: "souhaite", services: ["infogerance"] },
    ];
    const p = calculerPotentiel(sa, relations);
    expect(p.detenus.map((d) => d.code)).toEqual(["assurances_choses", "hypotheques"]);
    // Les hypothèques (0.25) sont détenues mais ne comptent pas dans le score.
    expect(p.score).toEqual({ detenus: 1, pertinents: 12 });
    expect(p.manquants.map((m) => m.code)).toContain("comptabilite");
    expect(p.manquants.map((m) => m.code)).toContain("infogerance");
    const pertinences = p.manquants.map((m) => m.pertinence);
    expect(pertinences).toEqual([...pertinences].sort((a, b) => b - a));
    expect(p.manquants.at(-1)?.code).toBe("conseil");
  });

  it("calcule les niveaux moyen et faible selon les seuils", () => {
    const courtage: RelationEntite = {
      entite: "courtage",
      statut: "actif",
      services: tousLesServices("courtage"),
    };
    const fiduciaire: RelationEntite = {
      entite: "fiduciaire",
      statut: "actif",
      services: tousLesServices("fiduciaire"),
    };
    const complet: RelationEntite[] = [
      courtage,
      fiduciaire,
      { entite: "informatique", statut: "actif", services: tousLesServices("informatique") },
    ];
    const faible = calculerPotentiel(sa, complet);
    expect(faible.manquants).toEqual([]);
    expect(faible.niveau).toBe("faible");
    expect(faible.libelle).toBe("Potentiel groupe : 12 / 12");

    const presque = calculerPotentiel(sa, [
      courtage,
      fiduciaire,
      { entite: "informatique", statut: "actif", services: ["infogerance", "materiel"] },
    ]);
    expect(presque.manquants.map((m) => m.code)).toEqual(["cloud_m365", "securite"]);
    expect(presque.manquants.length).toBeLessThan(SEUILS_NIVEAU.eleve);
    expect(presque.niveau).toBe("moyen");
    expect(estPotentielEleve(sa, complet)).toBe(false);
    expect(estPotentielEleve(sa, [])).toBe(true);
  });

  it("signale les services déjà visés par une opportunité ouverte", () => {
    const p = calculerPotentiel(sa, [], [{ entite: "fiduciaire", service: "fiscalite" }]);
    const fiscalite = p.manquants.find((m) => m.code === "fiscalite");
    expect(fiscalite?.enCours).toBe(true);
    expect(p.manquants.filter((m) => m.enCours)).toHaveLength(1);
  });

  it("adapte le dénominateur à une personne physique", () => {
    const p = calculerPotentiel({ type: "personne", formeJuridique: null }, [
      { entite: "courtage", statut: "actif", services: ["hypotheques"] },
    ]);
    // Assurances choses, personnes, LPP (0.5), hypothèques, fiscalité, conseil (0.5).
    expect(p.score).toEqual({ detenus: 1, pertinents: 6 });
    expect(p.manquants.map((m) => m.code)).not.toContain("comptabilite");
    expect(p.manquants.filter((m) => m.pertinence < 1).map((m) => m.code)).toEqual([
      "prevoyance_lpp",
      "conseil",
    ]);
  });
});
