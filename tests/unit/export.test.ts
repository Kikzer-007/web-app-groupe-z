import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  lettreColonne,
  lireFormat,
  nomFichier,
  NOTE_TRONQUE,
  reponseExport,
  serieExcel,
  versCsv,
  versXlsx,
  type Colonne,
} from "@/lib/export";

type Ligne = { nom: string; montant: number | null; date: Date | null; nombre: number };

const colonnes: Colonne<Ligne>[] = [
  { libelle: "Nom", valeur: (l) => l.nom },
  { libelle: "Montant", type: "montant", valeur: (l) => l.montant },
  { libelle: "Date", type: "date", valeur: (l) => l.date },
  { libelle: "Nombre", type: "entier", valeur: (l) => l.nombre },
];
const lignes: Ligne[] = [
  { nom: "Dupont; fils", montant: 1234.5, date: new Date("2026-12-18T10:00:00Z"), nombre: 3 },
  { nom: '=HYPERLINK("x")', montant: null, date: null, nombre: 0 },
  { nom: "A & B <SA>", montant: -12, date: null, nombre: 7 },
];

describe("export CSV", () => {
  it("écrit l'en-tête, protège les séparateurs et neutralise les formules", () => {
    const csv = versCsv(colonnes, lignes);
    expect(csv.startsWith("﻿Nom;Montant;Date;Nombre\r\n")).toBe(true);
    const rangees = csv.slice(1).trimEnd().split("\r\n");
    expect(rangees[1]).toBe('"Dupont; fils";1234.50;18.12.2026;3');
    expect(rangees[2]).toBe(`"'=HYPERLINK(""x"")";;;0`);
    expect(rangees[3]).toBe("A & B <SA>;-12.00;;7");
  });

  it("ajoute la note d'un export tronqué", () => {
    expect(versCsv(colonnes, [], { note: NOTE_TRONQUE })).toContain(NOTE_TRONQUE);
  });
});

describe("export Excel", () => {
  it("numérote les colonnes comme Excel", () => {
    expect([0, 25, 26, 27, 701, 702].map(lettreColonne)).toEqual([
      "A",
      "Z",
      "AA",
      "AB",
      "ZZ",
      "AAA",
    ]);
  });

  it("convertit les dates à l'heure de Zurich", () => {
    expect(serieExcel(new Date("2026-12-18T23:30:00Z"), false)).toBe(46375); // 19.12 à Zurich
    expect(serieExcel(new Date("1900-03-01T12:00:00Z"), false)).toBe(61);
    expect(serieExcel(new Date("2026-06-01T10:15:00Z"), true)).toBeCloseTo(46174 + 735 / 1440);
  });

  it("produit un classeur valide : en-tête gras, types, ligne figée, filtres", () => {
    const fichiers = unzipSync(versXlsx(colonnes, lignes, { feuille: "Clients: liste" }));
    expect(Object.keys(fichiers).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    const feuille = strFromU8(fichiers["xl/worksheets/sheet1.xml"]!);
    expect(feuille).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Nom</t>');
    expect(feuille).toContain('<c r="B2" s="4"><v>1234.5</v></c>');
    expect(feuille).toContain('<c r="C2" s="2"><v>46374</v></c>');
    expect(feuille).toContain("A &amp; B &lt;SA&gt;");
    expect(feuille).toContain('state="frozen"');
    expect(feuille).toContain('<autoFilter ref="A1:D4"/>');
    // Une formule reste un texte dans Excel (cellule inlineStr, jamais <f>).
    expect(feuille).not.toContain("<f>");
    const classeur = strFromU8(fichiers["xl/workbook.xml"]!);
    expect(classeur).toContain('<sheet name="Clients  liste"');
  });
});

describe("réponse HTTP", () => {
  it("lit le format demandé, CSV par défaut", () => {
    expect(lireFormat(new URLSearchParams("format=xlsx"))).toBe("xlsx");
    expect(lireFormat(new URLSearchParams("format=pdf"))).toBe("csv");
    expect(lireFormat(new URLSearchParams())).toBe("csv");
  });

  it("nomme le fichier sans accent ni espace", () => {
    expect(nomFichier("Échéances à venir", "xlsx", new Date("2026-12-18T08:00:00Z"))).toBe(
      "echeances-a-venir-2026-12-18.xlsx",
    );
  });

  it("renvoie le bon type de contenu", async () => {
    const xlsx = reponseExport({
      format: "xlsx",
      base: "clients",
      feuille: "Clients",
      colonnes,
      lignes,
    });
    expect(xlsx.headers.get("Content-Type")).toContain("spreadsheetml.sheet");
    expect(xlsx.headers.get("Cache-Control")).toBe("no-store");
    expect((await xlsx.arrayBuffer()).byteLength).toBeGreaterThan(500);
    const csv = reponseExport({
      format: "csv",
      base: "clients",
      feuille: "Clients",
      colonnes,
      lignes,
    });
    expect(csv.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(csv.headers.get("Content-Disposition")).toMatch(
      /filename="clients-\d{4}-\d{2}-\d{2}\.csv"/,
    );
  });
});

describe("dates et heures", () => {
  it("écrit date et heure une seule fois en CSV", () => {
    const csv = versCsv(
      [{ libelle: "Quand", type: "dateHeure", valeur: (d: Date) => d }],
      [new Date("2026-12-18T08:05:00Z")],
    );
    expect(csv).toContain("\r\n18.12.2026 09:05\r\n");
  });
});
