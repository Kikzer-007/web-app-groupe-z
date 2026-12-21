import { describe, expect, it } from "vitest";
import {
  ajouterMois,
  echeanceConservation,
  ficheAnonymisee,
  finRelation,
  planifierEffacement,
  prochaineEcheance,
  schemaDuree,
  schemaEffacement,
  schemaNumeroGroupe,
  statutApresEffacement,
  type Comptages,
  type DureeConservation,
} from "@/lib/nlpd/regles";
import { crc32, creerZip, lireZip } from "@/lib/nlpd/zip";

/** Phase 1, étape 8 : conservation, plan d'effacement, archive ZIP. */

const DUREES: DureeConservation[] = [
  { categorie: "salaire", dureeMois: 120, baseLegale: "CO 958f", pointDepart: "date_document" },
  { categorie: "correspondance", dureeMois: 12, baseLegale: "nLPD 6", pointDepart: "fin_relation" },
];
const AUJOURDHUI = new Date("2026-12-09T15:30:00Z");
const COMPTAGES: Comptages = {
  activite: 3,
  tache_commentaire: 0,
  tache: 1,
  consentement: 2,
  client_lien: 0,
  identifiant_externe: 1,
  affectation: 2,
  evenement_metier: 2,
  declenchement_regle: 2,
  opportunite: 1,
  echeance: 1,
  relance: 3,
  demande_piece: 1,
  element_validation: 1,
  ordre_externe: 1,
  donnees_entreprise: 1,
  affiliation_sociale: 2,
  piece_permanente: 3,
  acces: 2,
  mandat: 1,
  mandat_prestation: 3,
  mandat_membre: 2,
  processus: 0,
  saisie_temps: 0,
  controle: 0,
  anomalie: 0,
  demande_client: 0,
  prospect: 0,
  offre: 0,
  offre_ligne: 0,
  budget_mandat: 0,
  alerte_budget: 0,
  honoraire: 0,
  contact_client: 2,
  contact: 1,
  journal: 40,
};

describe("nLPD : échéances", () => {
  it("ajoute des mois en respectant les fins de mois", () => {
    expect(ajouterMois(new Date("2026-01-31T00:00:00Z"), 1).toISOString()).toBe(
      "2026-02-28T00:00:00.000Z",
    );
    expect(ajouterMois(new Date("2016-02-29T00:00:00Z"), 120).toISOString()).toBe(
      "2026-02-28T00:00:00.000Z",
    );
    expect(ajouterMois(new Date("2026-12-09T10:00:00Z"), 12).toISOString()).toBe(
      "2027-12-09T00:00:00.000Z",
    );
  });

  it("calcule l'échéance depuis la date du document ou la fin de la relation", () => {
    const doc = { createdAt: new Date("2020-03-15T09:00:00Z") };
    expect(echeanceConservation(DUREES[0]!, doc, null, AUJOURDHUI).toISOString()).toBe(
      "2030-03-15T00:00:00.000Z",
    );
    // Relation non terminée : elle finit le jour de l'effacement.
    expect(echeanceConservation(DUREES[1]!, doc, null, AUJOURDHUI).toISOString()).toBe(
      "2027-12-09T00:00:00.000Z",
    );
    expect(
      echeanceConservation(
        DUREES[1]!,
        doc,
        new Date("2024-06-30T00:00:00Z"),
        AUJOURDHUI,
      ).toISOString(),
    ).toBe("2025-06-30T00:00:00.000Z");
  });

  it("ne connaît la fin de relation que si toutes les entités sont terminées", () => {
    expect(finRelation([])).toBeNull();
    expect(finRelation([{ statut: "actif", jusqua: null }])).toBeNull();
    expect(
      finRelation([
        { statut: "termine", jusqua: new Date("2024-01-31T00:00:00Z") },
        { statut: "termine", jusqua: new Date("2025-06-30T00:00:00Z") },
      ])?.toISOString(),
    ).toBe("2025-06-30T00:00:00.000Z");
    expect(
      finRelation([
        { statut: "termine", jusqua: new Date("2024-01-31T00:00:00Z") },
        { statut: "actif", jusqua: null },
      ]),
    ).toBeNull();
  });
});

describe("nLPD : plan d'effacement", () => {
  const documents = [
    {
      id: "a",
      nom: "Décompte AVS.pdf",
      categorie: "salaire" as const,
      createdAt: new Date("2020-03-15T00:00:00Z"),
      supprimeLe: null,
    },
    {
      id: "b",
      nom: "Vieux décompte.pdf",
      categorie: "salaire" as const,
      createdAt: new Date("2010-01-01T00:00:00Z"),
      supprimeLe: null,
    },
    {
      id: "c",
      nom: "Lettre.pdf",
      categorie: "correspondance" as const,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      supprimeLe: null,
    },
    {
      id: "d",
      nom: "Supprimé.pdf",
      categorie: "salaire" as const,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      supprimeLe: new Date("2026-06-01T00:00:00Z"),
    },
    {
      id: "e",
      nom: "Sans durée.pdf",
      categorie: "identite" as const,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      supprimeLe: null,
    },
  ];

  it("conserve les documents sous obligation légale et efface le reste", () => {
    const plan = planifierEffacement(
      { documents, comptages: COMPTAGES, entites: [{ statut: "actif", jusqua: null }] },
      DUREES,
      AUJOURDHUI,
    );
    expect(plan[0]).toEqual({ type: "fiche", decision: "anonymisee" });
    expect(plan.filter((l) => l.type === "table")).toHaveLength(35);
    const parId = Object.fromEntries(
      plan.flatMap((l) => (l.type === "document" ? [[l.id, l]] : [])),
    );
    expect(parId["a"]).toMatchObject({
      decision: "conserve",
      jusquau: new Date("2030-03-15T00:00:00Z"),
      baseLegale: "CO 958f",
    });
    expect(parId["b"]).toMatchObject({ decision: "efface" });
    expect(parId["c"]).toMatchObject({
      decision: "conserve",
      jusquau: new Date("2027-12-09T00:00:00Z"),
    });
    expect(parId["d"]).toMatchObject({ decision: "efface" });
    expect(parId["e"]).toMatchObject({ decision: "efface" });
    expect(plan.at(-1)).toEqual({ type: "journal", nombre: 40, decision: "pseudonymise" });
    expect(statutApresEffacement(plan)).toBe("partiel");
    expect(prochaineEcheance(plan)?.toISOString()).toBe("2027-12-09T00:00:00.000Z");
  });

  it("est complet quand plus rien n'est à conserver", () => {
    const plan = planifierEffacement(
      { documents: [documents[1]!], comptages: COMPTAGES, entites: [] },
      DUREES,
      AUJOURDHUI,
    );
    expect(statutApresEffacement(plan)).toBe("termine");
    expect(prochaineEcheance(plan)).toBeNull();
  });

  it("anonymise la fiche en ne gardant que le numéro groupe", () => {
    const fiche = ficheAnonymisee("Z-000123");
    expect(fiche.nom).toBe("Client effacé Z-000123");
    expect(fiche.statut).toBe("efface");
    expect(Object.values(fiche).filter((v) => v !== null)).toEqual([
      "Client effacé Z-000123",
      "efface",
      "CH",
    ]);
  });

  it("valide les saisies", () => {
    expect(schemaNumeroGroupe.parse("42")).toBe("Z-000042");
    expect(schemaNumeroGroupe.parse(" z-7 ")).toBe("Z-000007");
    expect(schemaNumeroGroupe.parse("Z-000123")).toBe("Z-000123");
    expect(schemaNumeroGroupe.safeParse("Dupont").success).toBe(false);
    expect(schemaNumeroGroupe.safeParse("1234567").success).toBe(false);
    const clientId = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    expect(
      schemaEffacement.safeParse({ clientId, motif: "court", confirmation: "on" }).success,
    ).toBe(false);
    expect(
      schemaEffacement.safeParse({ clientId, motif: "Demande écrite du client du 01.12.2026" })
        .success,
    ).toBe(false);
    expect(
      schemaEffacement.safeParse({
        clientId,
        motif: "Demande écrite du client du 01.12.2026",
        confirmation: "on",
      }).success,
    ).toBe(true);
    expect(
      schemaDuree.safeParse({
        categorie: "salaire",
        dureeMois: "120",
        baseLegale: "CO 958f",
        pointDepart: "date_document",
      }),
    ).toMatchObject({ success: true, data: { dureeMois: 120 } });
    expect(
      schemaDuree.safeParse({
        categorie: "salaire",
        dureeMois: "0",
        baseLegale: "x",
        pointDepart: "date_document",
      }).success,
    ).toBe(false);
  });
});

describe("nLPD : archive ZIP", () => {
  it("calcule le CRC-32 de référence", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it("écrit une archive relisible, noms UTF-8, contenus intacts", () => {
    const json = new TextEncoder().encode('{"numeroGroupe":"Z-000001"}');
    const pdf = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");
    const archive = creerZip(
      [
        { nom: "client.json", contenu: json },
        { nom: "documents/Décompte AVS 2026.pdf", contenu: pdf },
        { nom: "vide.txt", contenu: new Uint8Array(0) },
      ],
      new Date("2026-12-09T10:00:00Z"),
    );
    expect(Array.from(archive.subarray(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const lues = lireZip(archive);
    expect(lues.map((e) => e.nom)).toEqual([
      "client.json",
      "documents/Décompte AVS 2026.pdf",
      "vide.txt",
    ]);
    expect(new TextDecoder().decode(lues[0]!.contenu)).toBe('{"numeroGroupe":"Z-000001"}');
    expect(Buffer.from(lues[1]!.contenu).equals(Buffer.from(pdf))).toBe(true);
    expect(lues[2]!.contenu.byteLength).toBe(0);
    expect(() =>
      creerZip([
        { nom: "a", contenu: json },
        { nom: "a", contenu: json },
      ]),
    ).toThrow(/double/);
  });
});
