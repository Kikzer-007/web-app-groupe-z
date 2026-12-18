import { strToU8, zipSync } from "fflate";
import { formaterDate, formaterDateHeure } from "@/lib/format";

/**
 * Brique d'export commune (FMS lot 2, étape 2.0) : une description de
 * colonnes, deux formats. CSV : point-virgule, UTF-8 avec BOM, comme les
 * exports existants (Excel fr-CH l'ouvre directement). Excel : un `.xlsx`
 * minimal écrit ici (fflate pour la compression), avec colonnes typées,
 * première ligne figée et filtres activés.
 */

export type TypeColonne = "texte" | "entier" | "nombre" | "montant" | "date" | "dateHeure";
export type ValeurCellule = string | number | Date | null | undefined;

export type Colonne<T> = {
  libelle: string;
  type?: TypeColonne;
  valeur: (ligne: T) => ValeurCellule;
  /** Largeur Excel en caractères ; déduite du libellé si absente. */
  largeur?: number;
};

export type FormatExport = "csv" | "xlsx";

/** Au-delà, l'export est tronqué : le fichier et le journal d'audit le disent. */
export const PLAFOND_EXPORT = 5000;

export function lireFormat(parametres: URLSearchParams): FormatExport {
  return parametres.get("format") === "xlsx" ? "xlsx" : "csv";
}

export const NOTE_TRONQUE = `Export limité aux ${PLAFOND_EXPORT} premières lignes : affinez les filtres.`;

// ---------------------------------------------------------------- CSV

/** Texte d'une cellule CSV. Neutralise les formules (=, +, -, @) d'un texte. */
function texteCsv(valeur: ValeurCellule, type: TypeColonne): string {
  if (valeur === null || valeur === undefined) {
    return "";
  }
  if (valeur instanceof Date) {
    return type === "dateHeure" ? formaterDateHeure(valeur) : formaterDate(valeur);
  }
  if (typeof valeur === "number") {
    return type === "montant" ? valeur.toFixed(2) : String(valeur);
  }
  return /^[=+\-@\t\r]/.test(valeur) ? `'${valeur}` : valeur;
}

function celluleCsv(texte: string): string {
  return /[;"\n\r]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

export function versCsv<T>(
  colonnes: readonly Colonne<T>[],
  lignes: readonly T[],
  options: { note?: string } = {},
): string {
  const corps = [
    colonnes.map((c) => celluleCsv(c.libelle)),
    ...lignes.map((l) => colonnes.map((c) => celluleCsv(texteCsv(c.valeur(l), c.type ?? "texte")))),
    ...(options.note ? [[celluleCsv(options.note)]] : []),
  ];
  return `﻿${corps.map((l) => l.join(";")).join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------- Excel

/** Lettre(s) de colonne Excel : 0 → A, 25 → Z, 26 → AA. */
export function lettreColonne(index: number): string {
  let n = index + 1;
  let lettres = "";
  while (n > 0) {
    const reste = (n - 1) % 26;
    lettres = String.fromCharCode(65 + reste) + lettres;
    n = Math.floor((n - 1) / 26);
  }
  return lettres;
}

/** Échappe le XML et retire les caractères de contrôle interdits. */
function xml(texte: string): string {
  return texte
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Numéro de série Excel d'une date (jours depuis le 30.12.1899), à l'heure de Zurich. */
export function serieExcel(date: Date, avecHeure: boolean): number {
  const parties = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Zurich",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const jour = Date.UTC(Number(parties.year), Number(parties.month) - 1, Number(parties.day));
  const serie = jour / 86_400_000 + 25_569;
  return avecHeure ? serie + (Number(parties.hour) * 60 + Number(parties.minute)) / 1440 : serie;
}

/** Styles : 0 normal, 1 en-tête gras, 2 date, 3 date et heure, 4 montant, 5 entier. */
const STYLE: Record<TypeColonne, number> = {
  texte: 0,
  nombre: 0,
  entier: 5,
  montant: 4,
  date: 2,
  dateHeure: 3,
};

function cellule(ref: string, valeur: ValeurCellule, type: TypeColonne): string {
  if (valeur === null || valeur === undefined || valeur === "") {
    return "";
  }
  if (valeur instanceof Date) {
    return `<c r="${ref}" s="${STYLE[type === "dateHeure" ? "dateHeure" : "date"]}"><v>${serieExcel(valeur, type === "dateHeure")}</v></c>`;
  }
  if (typeof valeur === "number" && Number.isFinite(valeur)) {
    return `<c r="${ref}" s="${STYLE[type]}"><v>${valeur}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(valeur))}</t></is></c>`;
}

const ENTETE_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function feuilleXml<T>(colonnes: readonly Colonne<T>[], lignes: readonly T[], note?: string) {
  const derniere = lettreColonne(Math.max(colonnes.length - 1, 0));
  const largeurs = colonnes
    .map((c, i) => {
      const largeur = c.largeur ?? Math.min(Math.max(c.libelle.length + 4, 12), 60);
      return `<col min="${i + 1}" max="${i + 1}" width="${largeur}" customWidth="1"/>`;
    })
    .join("");
  const entete = `<row r="1">${colonnes
    .map(
      (c, i) =>
        `<c r="${lettreColonne(i)}1" s="1" t="inlineStr"><is><t xml:space="preserve">${xml(c.libelle)}</t></is></c>`,
    )
    .join("")}</row>`;
  const rangees = lignes
    .map((l, n) => {
      const r = n + 2;
      return `<row r="${r}">${colonnes
        .map((c, i) => cellule(`${lettreColonne(i)}${r}`, c.valeur(l), c.type ?? "texte"))
        .join("")}</row>`;
    })
    .join("");
  const ligneNote = note
    ? `<row r="${lignes.length + 3}">${cellule(`A${lignes.length + 3}`, note, "texte")}</row>`
    : "";
  return (
    ENTETE_XML +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${largeurs}</cols>` +
    `<sheetData>${entete}${rangees}${ligneNote}</sheetData>` +
    `<autoFilter ref="A1:${derniere}${lignes.length + 1}"/>` +
    "</worksheet>"
  );
}

const STYLES_XML =
  ENTETE_XML +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="6">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  "</cellXfs>" +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  "</styleSheet>";

/** Nom de feuille Excel valide : 31 caractères, sans : \ / ? * [ ]. */
function nomFeuille(nom: string): string {
  return nom.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Export";
}

export function versXlsx<T>(
  colonnes: readonly Colonne<T>[],
  lignes: readonly T[],
  options: { feuille: string; note?: string },
): Uint8Array {
  const fichiers = {
    "[Content_Types].xml": strToU8(
      ENTETE_XML +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        "</Types>",
    ),
    "_rels/.rels": strToU8(
      ENTETE_XML +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    ),
    "xl/workbook.xml": strToU8(
      ENTETE_XML +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${xml(nomFeuille(options.feuille))}" sheetId="1" r:id="rId1"/></sheets>` +
        `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(nomFeuille(options.feuille)).replace(/'/g, "''")}'!$A$1:$${lettreColonne(Math.max(colonnes.length - 1, 0))}$${lignes.length + 1}</definedName></definedNames>` +
        "</workbook>",
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      ENTETE_XML +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        "</Relationships>",
    ),
    "xl/styles.xml": strToU8(STYLES_XML),
    "xl/worksheets/sheet1.xml": strToU8(feuilleXml(colonnes, lignes, options.note)),
  };
  return zipSync(fichiers, { level: 6 });
}

// ---------------------------------------------------------------- Réponse HTTP

/** Nom de fichier sûr : lettres, chiffres, tirets ; suivi de la date du jour. */
export function nomFichier(base: string, format: FormatExport, jour = new Date()): string {
  const propre = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${propre || "export"}-${jour.toISOString().slice(0, 10)}.${format}`;
}

export function reponseExport<T>({
  format,
  base,
  feuille,
  colonnes,
  lignes,
  tronque = false,
}: {
  format: FormatExport;
  base: string;
  feuille: string;
  colonnes: readonly Colonne<T>[];
  lignes: readonly T[];
  tronque?: boolean;
}): Response {
  const note = tronque ? NOTE_TRONQUE : undefined;
  const entetes = {
    "Content-Disposition": `attachment; filename="${nomFichier(base, format)}"`,
    "Cache-Control": "no-store",
  };
  if (format === "xlsx") {
    const octets = versXlsx(colonnes, lignes, { feuille, note });
    return new Response(octets as BodyInit, {
      headers: {
        ...entetes,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }
  return new Response(versCsv(colonnes, lignes, { note }), {
    headers: { ...entetes, "Content-Type": "text/csv; charset=utf-8" },
  });
}
