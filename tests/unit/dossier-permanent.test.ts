import { describe, expect, it } from "vitest";
import {
  codeRubrique,
  estExterne,
  formaterTaux,
  RUBRIQUES_DEPART,
  resumerPieces,
  schemaAffiliation,
  schemaDonneesEntreprise,
  schemaLien,
  schemaPiece,
  schemaRubrique,
  schemaTaux,
} from "@/lib/dossier/regles";

/** Dossier permanent (évolution du 14.12.2026) : saisies, résumé des pièces. */

const CLIENT = "0193b3a0-0000-7000-8000-000000000001";
const RUBRIQUE = "0193b3a0-0000-7000-8000-000000000002";
const DOCUMENT = "0193b3a0-0000-7000-8000-000000000003";

describe("taux", () => {
  it("accepte la virgule, le point et le signe %", () => {
    expect(schemaTaux.parse("1,25")).toBe("1.25");
    expect(schemaTaux.parse("1.250 %")).toBe("1.250");
    expect(schemaTaux.parse(" 5 ")).toBe("5");
    expect(schemaTaux.parse("")).toBeUndefined();
  });
  it("refuse au-delà de 100 % ou plus de trois décimales", () => {
    expect(schemaTaux.safeParse("100.5").success).toBe(false);
    expect(schemaTaux.safeParse("1.2345").success).toBe(false);
    expect(schemaTaux.safeParse("-1").success).toBe(false);
    expect(schemaTaux.safeParse("abc").success).toBe(false);
  });
  it("s'affiche à la suisse", () => {
    expect(formaterTaux("1.250")).toBe("1,25 %");
    expect(formaterTaux(null)).toBe("—");
  });
});

describe("lien vers l'assureur", () => {
  it("complète le schéma https et garde http ou https", () => {
    expect(schemaLien.parse("www.assureur.ch")).toBe("https://www.assureur.ch");
    expect(schemaLien.parse(" https://portail.assureur.ch/login ")).toBe(
      "https://portail.assureur.ch/login",
    );
    expect(schemaLien.parse("http://assureur.ch")).toBe("http://assureur.ch");
    expect(schemaLien.parse("")).toBeUndefined();
  });
  it("refuse tout autre protocole ou une adresse sans domaine", () => {
    for (const v of [
      "javascript:alert(1)",
      "data:text/html,x",
      "file:///etc/passwd",
      "ftp://a.ch",
      "https://localhost",
      "pas une adresse",
    ]) {
      expect(schemaLien.safeParse(v).success, v).toBe(false);
    }
  });
});

describe("saisies", () => {
  it("numéros d'entreprise : les champs vides deviennent absents", () => {
    const lu = schemaDonneesEntreprise.parse({
      clientId: CLIENT,
      numeroRc: " CH-550.1.234.567-8 ",
      numeroRee: "",
    });
    expect(lu.numeroRc).toBe("CH-550.1.234.567-8");
    expect(lu.numeroRee).toBeUndefined();
  });
  it("affiliation : type et assureur obligatoires, placement inconnu par défaut", () => {
    expect(schemaAffiliation.safeParse({ clientId: CLIENT, type: "laa" }).success).toBe(false);
    const lu = schemaAffiliation.parse({
      clientId: CLIENT,
      type: "laa",
      assureur: "Assureur Fictif",
      tauxEmploye: "1,2",
      placement: "nimporte",
    });
    expect(lu.placement).toBe("inconnu");
    expect(lu.tauxEmploye).toBe("1.2");
    expect(lu.id).toBeUndefined();
  });
  it("pièce : pas de document pour une pièce non concernée ou manquante", () => {
    const base = { clientId: CLIENT, rubriqueId: RUBRIQUE, documentId: DOCUMENT };
    expect(schemaPiece.safeParse({ ...base, etat: "fournie" }).success).toBe(true);
    expect(schemaPiece.safeParse({ ...base, etat: "non_concernee" }).success).toBe(false);
    expect(schemaPiece.safeParse({ ...base, etat: "manquante" }).success).toBe(false);
    expect(schemaPiece.safeParse({ ...base, etat: "a_verifier", documentId: "" }).success).toBe(
      true,
    );
  });
  it("rubrique : la case « active » décochée vaut faux", () => {
    const lu = schemaRubrique.parse({
      libelle: "Bail commercial",
      categorieDocument: "contrat",
      ordre: "40",
    });
    expect(lu.active).toBe(false);
    expect(lu.ordre).toBe(40);
    expect(schemaRubrique.parse({ ...lu, active: "on" }).active).toBe(true);
  });
});

describe("rubriques", () => {
  it("la liste de départ a des codes uniques et valides, sans numérotation", () => {
    const codes = RUBRIQUES_DEPART.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const r of RUBRIQUES_DEPART) {
      expect(r.code).toMatch(/^[a-z][a-z0-9_]{1,49}$/);
      expect(r.libelle).not.toMatch(/^\d/);
    }
  });
  it("le code dérive du libellé, sans accents ni doublon", () => {
    expect(codeRubrique("Procès-verbaux d'AG", new Set())).toBe("proces_verbaux_d_ag");
    expect(codeRubrique("Statuts", new Set(["statuts"]))).toBe("statuts_2");
    expect(codeRubrique("2e pilier", new Set())).toMatch(/^r_2e_pilier$/);
    expect(codeRubrique("!!!", new Set())).toBe("rubrique");
  });
});

describe("résumé des pièces", () => {
  const rubriques = [
    { id: "a", libelle: "Statuts", ordre: 20, active: true },
    { id: "b", libelle: "Extrait RC", ordre: 10, active: true },
    { id: "c", libelle: "Leasing", ordre: 30, active: true },
    { id: "d", libelle: "Ancienne rubrique", ordre: 5, active: false },
    { id: "e", libelle: "Retirée sans pièce", ordre: 1, active: false },
  ];
  it("suit l'ordre de la liste, garde les rubriques retirées déjà renseignées", () => {
    const { lignes } = resumerPieces(rubriques, [
      { rubriqueId: "d", statut: "fournie" as const },
      { rubriqueId: "a", statut: "manquante" as const },
    ]);
    expect(lignes.map((l) => [l.rubrique.id, l.etat])).toEqual([
      ["d", "fournie"],
      ["b", "a_verifier"],
      ["a", "manquante"],
      ["c", "a_verifier"],
    ]);
  });
  it("compte les pièces attendues sans les non concernées", () => {
    const { comptes } = resumerPieces(rubriques, [
      { rubriqueId: "a", statut: "fournie" as const },
      { rubriqueId: "c", statut: "non_concernee" as const },
    ]);
    expect(comptes).toEqual({
      a_verifier: 1,
      fournie: 1,
      manquante: 0,
      non_concernee: 1,
      total: 3,
      attendues: 2,
    });
  });
  it("une affiliation externe est repérée", () => {
    expect(estExterne({ placement: "externe" })).toBe(true);
    expect(estExterne({ placement: "groupe" })).toBe(false);
  });
});
