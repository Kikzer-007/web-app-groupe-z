import { describe, expect, it } from "vitest";
import { comparerDetails, lireIndicateurs, synthese } from "@/lib/crm/indicateurs";

const lignes = [
  { code: "prospects_nouveaux", cle: "Salon ou événement", nombre: "3", montant: null },
  { code: "prospects_nouveaux", cle: "Recommandation", nombre: "1", montant: null },
  { code: "prospects_convertis", cle: null, nombre: "1", montant: null },
  { code: "offres_envoyees", cle: null, nombre: "4", montant: "12000.50" },
  { code: "offres_acceptees", cle: null, nombre: "1", montant: "5000" },
  { code: "offres_refusees", cle: null, nombre: "3", montant: "7000.50" },
  { code: "signatures", cle: null, nombre: "2", montant: "9000" },
  { code: "delai_signature", cle: null, nombre: "21.5", montant: null },
  { code: "pertes", cle: "Prix", nombre: "2", montant: "4000" },
  { code: "pipeline", cle: "proposee", nombre: "2", montant: "3000" },
  { code: "pipeline_pondere", cle: null, nombre: "2", montant: "900" },
];

describe("indicateurs commerciaux", () => {
  it("lit les lignes de la base et calcule les taux", () => {
    const i = lireIndicateurs(lignes);
    expect(i.prospectsNouveaux).toBe(4);
    expect(i.prospectsParOrigine.map((d) => d.cle)).toEqual([
      "Salon ou événement",
      "Recommandation",
    ]);
    expect(i.tauxConversion).toBe(0.25);
    expect(i.offresEnvoyees).toEqual({ nombre: 4, montant: 12000.5 });
    expect(i.tauxAcceptation).toBe(0.25);
    expect(i.delaiSignature).toBe(21.5);
    expect(i.pipeline).toEqual([
      { statut: "detectee", nombre: 0, montant: 0 },
      { statut: "proposee", nombre: 2, montant: 3000 },
      { statut: "offre_en_cours", nombre: 0, montant: 0 },
    ]);
    expect(i.pipelineOuvert).toBe(3000);
    expect(i.pipelinePondere).toBe(900);
  });

  it("sans données : zéros, et pas de taux ni de délai", () => {
    const i = lireIndicateurs([]);
    expect(i.prospectsNouveaux).toBe(0);
    expect(i.tauxConversion).toBeNull();
    expect(i.tauxAcceptation).toBeNull();
    expect(i.delaiSignature).toBeNull();
    expect(i.pertes).toEqual([]);
  });

  it("compare les détails aux deux périodes, les plus fréquents d'abord", () => {
    expect(
      comparerDetails(
        [{ cle: "Prix", nombre: 2, montant: 4000 }],
        [
          { cle: "Concurrent choisi", nombre: 3, montant: 100 },
          { cle: "Prix", nombre: 1, montant: 50 },
        ],
      ),
    ).toEqual([
      { cle: "Prix", nombre: 2, nombreN1: 1, montant: 4000 },
      { cle: "Concurrent choisi", nombre: 0, nombreN1: 3, montant: null },
    ]);
  });

  it("la synthèse compare à l'année précédente, sauf le pipeline du jour", () => {
    const s = synthese(lireIndicateurs(lignes), lireIndicateurs([]));
    expect(s.find((l) => l.cle === "prospects")).toMatchObject({ valeur: 4, valeurN1: 0 });
    expect(s.find((l) => l.cle === "pipeline_pondere")).toMatchObject({
      valeur: 900,
      jour: true,
    });
    expect(s.find((l) => l.cle === "conversion")).toMatchObject({ valeur: 0.25, valeurN1: null });
    expect(s.find((l) => l.cle === "conversion")?.jour).toBeUndefined();
    expect(s.find((l) => l.cle === "delai")).toMatchObject({ valeur: 21.5, valeurN1: null });
  });
});
