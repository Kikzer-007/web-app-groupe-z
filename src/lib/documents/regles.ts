import { z } from "zod";
import type { DocumentCategorie, EntiteCode, Sensibilite } from "@/generated/prisma/enums";
import { SENSIBILITE_PAR_CATEGORIE } from "@/lib/clients/referentiels";

/**
 * Règles pures des documents (sans base ni stockage) : limites, types
 * autorisés détectés par signature binaire, nom nettoyé, sensibilité minimale,
 * schémas zod des formulaires. Testées unitairement.
 */

export const TAILLE_MAX_MO = 25;
export const TAILLE_MAX_OCTETS = TAILLE_MAX_MO * 1024 * 1024;

/** Types acceptés au dépôt : PDF, images, documents Office, texte (docs/questions.md Q12). */
export const TYPES_AUTORISES = {
  "application/pdf": { extensions: ["pdf"], libelle: "PDF", apercu: true },
  "image/jpeg": { extensions: ["jpg", "jpeg"], libelle: "Image JPEG", apercu: true },
  "image/png": { extensions: ["png"], libelle: "Image PNG", apercu: true },
  "image/webp": { extensions: ["webp"], libelle: "Image WebP", apercu: true },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    extensions: ["docx"],
    libelle: "Word",
    apercu: false,
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    extensions: ["xlsx"],
    libelle: "Excel",
    apercu: false,
  },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    extensions: ["pptx"],
    libelle: "PowerPoint",
    apercu: false,
  },
  "application/msword": { extensions: ["doc"], libelle: "Word (ancien format)", apercu: false },
  "application/vnd.ms-excel": {
    extensions: ["xls"],
    libelle: "Excel (ancien format)",
    apercu: false,
  },
  "text/plain": { extensions: ["txt"], libelle: "Texte", apercu: false },
  "text/csv": { extensions: ["csv"], libelle: "CSV", apercu: false },
} as const satisfies Record<
  string,
  { extensions: readonly string[]; libelle: string; apercu: boolean }
>;

export type MimeAutorise = keyof typeof TYPES_AUTORISES;

export const EXTENSIONS_AUTORISEES: readonly string[] = Object.values(TYPES_AUTORISES).flatMap(
  (t) => t.extensions,
);

/** Extension (minuscule, sans point) d'un nom de fichier ; vide si absente. */
export function extensionDe(nom: string): string {
  const base = (nom.split(/[\\/]/).pop() ?? "").trim();
  const point = base.lastIndexOf(".");
  return point > 0 ? base.slice(point + 1).toLowerCase() : "";
}

function commencePar(octets: Uint8Array, signature: number[], decalage = 0): boolean {
  return signature.every((o, i) => octets[decalage + i] === o);
}

/** Texte : UTF-8 valide, sans caractère de contrôle autre que tabulation et sauts de ligne. */
function estTexte(octets: Uint8Array): boolean {
  if (octets.length === 0) {
    return false;
  }
  try {
    const texte = new TextDecoder("utf-8", { fatal: true }).decode(octets);
    return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(texte);
  } catch {
    return false;
  }
}

/**
 * Type réel d'un fichier d'après sa signature binaire, confronté à l'extension
 * annoncée : un `.pdf` qui n'est pas un PDF est refusé. Les conteneurs
 * partagés (ZIP pour docx/xlsx/pptx, OLE2 pour doc/xls) sont départagés par
 * l'extension, qui doit appartenir à la même famille.
 */
export function detecterType(octets: Uint8Array, nomFichier: string): MimeAutorise | null {
  const extension = extensionDe(nomFichier);
  let mime: MimeAutorise | null = null;
  if (commencePar(octets, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    mime = "application/pdf";
  } else if (commencePar(octets, [0xff, 0xd8, 0xff])) {
    mime = "image/jpeg";
  } else if (commencePar(octets, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    mime = "image/png";
  } else if (
    commencePar(octets, [0x52, 0x49, 0x46, 0x46]) &&
    commencePar(octets, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    mime = "image/webp";
  } else if (commencePar(octets, [0x50, 0x4b, 0x03, 0x04])) {
    const zip: Partial<Record<string, MimeAutorise>> = {
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    };
    mime = zip[extension] ?? null;
  } else if (commencePar(octets, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    const ole: Partial<Record<string, MimeAutorise>> = {
      doc: "application/msword",
      xls: "application/vnd.ms-excel",
    };
    mime = ole[extension] ?? null;
  } else if ((extension === "txt" || extension === "csv") && estTexte(octets)) {
    mime = extension === "csv" ? "text/csv" : "text/plain";
  }
  if (!mime) {
    return null;
  }
  const extensions: readonly string[] = TYPES_AUTORISES[mime].extensions;
  return extensions.includes(extension) ? mime : null;
}

/** Un type peut-il s'afficher dans le navigateur (aperçu `inline`) ? */
export function peutAfficherEnLigne(mimeType: string): boolean {
  return mimeType in TYPES_AUTORISES && TYPES_AUTORISES[mimeType as MimeAutorise].apercu;
}

export const LONGUEUR_MAX_NOM = 150;

/**
 * Nom affiché : sans chemin, normalisé (NFC), sans caractères de contrôle ni
 * caractères réservés des systèmes de fichiers, espaces condensés, longueur
 * bornée en gardant l'extension. Jamais utilisé comme clé de stockage.
 */
export function nettoyerNom(nom: string): string {
  const base = (nom.split(/[\\/]/).pop() ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (base === "") {
    return "document";
  }
  if (base.length <= LONGUEUR_MAX_NOM) {
    return base;
  }
  const extension = extensionDe(base);
  const suffixe = extension ? `.${extension}` : "";
  return base.slice(0, LONGUEUR_MAX_NOM - suffixe.length).trimEnd() + suffixe;
}

/**
 * La sensibilité ne peut pas descendre sous celle de la catégorie : un
 * document « salaire » reste « salaire » (ou plus), jamais « normale ».
 */
export function sensibiliteAutorisee(categorie: DocumentCategorie, sensibilite: Sensibilite) {
  const minimale = SENSIBILITE_PAR_CATEGORIE[categorie];
  return minimale === "normale" || sensibilite === minimale;
}

/** Clé opaque dans le stockage : jamais le nom d'origine. */
export function cleStockage(clientId: string, documentId: string): string {
  return `clients/${clientId}/${documentId}`;
}

const MOTIF_CLE =
  /^clients\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Les implémentations de stockage refusent toute clé hors de ce motif (pas de traversée). */
export function estCleValide(cle: string): boolean {
  return MOTIF_CLE.test(cle);
}

/** Taille lisible, en français de Suisse : « 1.2 Mo », « 350 ko ». */
export function formaterTaille(octets: number): string {
  if (octets < 1024) {
    return `${octets} o`;
  }
  if (octets < 1024 * 1024) {
    return `${Math.round(octets / 1024)} ko`;
  }
  return `${(octets / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} Mo`;
}

/** En-tête Content-Disposition : nom ASCII de repli et nom UTF-8 (RFC 5987). */
export function dispositionContenu(nom: string, mode: "attachment" | "inline"): string {
  const repli = nom.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${mode}; filename="${repli}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const CATEGORIES_DOCUMENT = [
  "identite",
  "contrat",
  "police",
  "correspondance",
  "comptable",
  "fiscal",
  "salaire",
  "sante",
  "consentement",
  "autre",
] as const satisfies readonly DocumentCategorie[];

export const SENSIBILITES = [
  "normale",
  "sante",
  "salaire",
  "fiscal",
] as const satisfies readonly Sensibilite[];

export const schemaDepot = z
  .object({
    clientId: z.uuid(),
    categorie: z.enum(CATEGORIES_DOCUMENT, { message: "Choisissez une catégorie" }),
    sensibilite: z.preprocess(vide, z.enum(SENSIBILITES).optional()),
    entite: z.preprocess(
      vide,
      z.enum(["courtage", "fiduciaire", "informatique"] satisfies EntiteCode[]).optional(),
    ),
    /** Scan d'un consentement signé à rattacher (catégorie « consentement »). */
    consentementId: z.preprocess(vide, z.uuid().optional()),
  })
  .transform((s) => ({
    ...s,
    sensibilite: s.sensibilite ?? SENSIBILITE_PAR_CATEGORIE[s.categorie],
  }))
  .superRefine((s, ctx) => {
    if (!sensibiliteAutorisee(s.categorie, s.sensibilite)) {
      ctx.addIssue({
        code: "custom",
        path: ["sensibilite"],
        message: "La sensibilité ne peut pas être inférieure à celle de la catégorie",
      });
    }
    if (s.consentementId && s.categorie !== "consentement") {
      ctx.addIssue({
        code: "custom",
        path: ["consentementId"],
        message: "Un scan de consentement doit être déposé dans la catégorie « Consentement »",
      });
    }
  });
export type SaisieDepot = z.output<typeof schemaDepot>;

export const schemaSuppression = z.object({
  clientId: z.uuid(),
  documentId: z.uuid(),
});
export type SaisieSuppression = z.infer<typeof schemaSuppression>;

/** Fichier reçu d'un formulaire : nom d'origine et contenu. */
export type FichierRecu = { nom: string; octets: Uint8Array };

/** Contrôles du fichier avant toute écriture : taille, type réel, nom. */
export function verifierFichier(
  fichier: FichierRecu,
): { ok: true; nom: string; mimeType: MimeAutorise } | { ok: false; erreur: string } {
  if (fichier.octets.byteLength === 0) {
    return { ok: false, erreur: "Le fichier est vide." };
  }
  if (fichier.octets.byteLength > TAILLE_MAX_OCTETS) {
    return { ok: false, erreur: `Le fichier dépasse ${TAILLE_MAX_MO} Mo.` };
  }
  const mimeType = detecterType(fichier.octets, fichier.nom);
  if (!mimeType) {
    return {
      ok: false,
      erreur: `Type de fichier refusé. Formats acceptés : ${EXTENSIONS_AUTORISEES.join(", ")} (le contenu doit correspondre à l'extension).`,
    };
  }
  return { ok: true, nom: nettoyerNom(fichier.nom), mimeType };
}
