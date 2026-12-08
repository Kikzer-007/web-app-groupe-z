import { createHash } from "node:crypto";
import { z } from "zod";
import type { CodeConsentement, ConsentementStatut } from "@/generated/prisma/enums";

/**
 * Règles métier des consentements papier (phase 1, étape 5 ; docs/questions.md Q11).
 * Fonctions pures, testées dans tests/unit/consentements.test.ts.
 *
 * Cycle de vie : à signer → signé | refusé ; signé → révoqué (motif obligatoire).
 * Un consentement refusé ou révoqué ne revient jamais en arrière : on en crée un
 * nouveau. La version du texte signée est figée (empreinte SHA-256 du contenu).
 */

export const CODES_CONSENTEMENT = [
  "traitement_donnees",
  "partage_intra_groupe",
  "communication",
] as const satisfies readonly CodeConsentement[];

export const LIBELLES_CODE_CONSENTEMENT: Readonly<Record<CodeConsentement, string>> = {
  traitement_donnees: "Traitement des données personnelles",
  partage_intra_groupe: "Partage des données entre les entités du groupe",
  communication: "Communications et informations",
};

/** Empreinte du texte au moment de l'impression : preuve de la version signée. */
export function empreinteTexte(contenu: string): string {
  return createHash("sha256").update(contenu, "utf8").digest("hex");
}

export type ActionConsentement = "signer" | "refuser" | "revoquer";

const TRANSITIONS: Readonly<Record<ConsentementStatut, readonly ActionConsentement[]>> = {
  a_signer: ["signer", "refuser"],
  signe: ["revoquer"],
  refuse: [],
  revoque: [],
};

export function transitionAutorisee(statut: ConsentementStatut, action: ActionConsentement) {
  return TRANSITIONS[statut].includes(action);
}

export const MESSAGES_TRANSITION: Readonly<Record<ActionConsentement, string>> = {
  signer: "Seul un consentement à signer peut être enregistré comme signé.",
  refuser: "Seul un consentement à signer peut être enregistré comme refusé.",
  revoquer: "Seul un consentement signé peut être révoqué.",
};

/** « 2026-12-08 » (champ date) ou « 08.12.2026 » (saisie suisse) → Date à minuit UTC. */
const dateSaisie = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    const ch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v);
    const [a, m, j] = iso ? [iso[1], iso[2], iso[3]] : ch ? [ch[3], ch[2], ch[1]] : [];
    const date = a && m && j ? new Date(`${a}-${m}-${j}T00:00:00Z`) : null;
    if (
      !date ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== `${a}-${m}-${j}`
    ) {
      ctx.addIssue({ code: "custom", message: "Date invalide (JJ.MM.AAAA)" });
      return z.NEVER;
    }
    if (date.getTime() > aujourdhuiUtc().getTime()) {
      ctx.addIssue({ code: "custom", message: "La date ne peut pas être dans le futur" });
      return z.NEVER;
    }
    return date;
  });

/** Date du jour (Europe/Zurich) à minuit UTC, comparable aux colonnes `date`. */
export function aujourdhuiUtc(maintenant: Date = new Date()): Date {
  const parties = new Intl.DateTimeFormat("fr-CH", {
    timeZone: "Europe/Zurich",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(maintenant);
  const lire = (type: string) => parties.find((p) => p.type === type)?.value ?? "";
  return new Date(`${lire("year")}-${lire("month")}-${lire("day")}T00:00:00Z`);
}

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const schemaNouveauConsentement = z.object({
  clientId: z.uuid(),
  code: z.enum(CODES_CONSENTEMENT),
});
export type SaisieNouveauConsentement = z.infer<typeof schemaNouveauConsentement>;

export const schemaSignature = z.object({
  clientId: z.uuid(),
  consentementId: z.uuid(),
  signeLe: dateSaisie,
});
export type SaisieSignature = z.infer<typeof schemaSignature>;

export const schemaRefus = z.object({
  clientId: z.uuid(),
  consentementId: z.uuid(),
  refuseLe: dateSaisie,
});
export type SaisieRefus = z.infer<typeof schemaRefus>;

export const schemaRevocation = z.object({
  clientId: z.uuid(),
  consentementId: z.uuid(),
  revoqueLe: dateSaisie,
  motif: z.preprocess(
    vide,
    z
      .string({ error: "Le motif de la révocation est obligatoire" })
      .trim()
      .min(3, "Le motif doit faire au moins 3 caractères")
      .max(500, "Le motif est limité à 500 caractères"),
  ),
});
export type SaisieRevocation = z.infer<typeof schemaRevocation>;

/** Ce qu'il faut d'un consentement pour en déduire l'état affiché. */
export type ConsentementResume = {
  statut: ConsentementStatut;
  createdAt: Date;
  signeLe?: Date | null;
  refuseLe?: Date | null;
  revoqueLe?: Date | null;
  texte: { code: CodeConsentement; version: number };
};

export type TexteEnVigueur = { code: CodeConsentement; version: number };

export type EtatConsentement =
  | { statut: "aucun" }
  | {
      statut: ConsentementStatut;
      version: number;
      date: Date | null;
      /** Signé sur une version antérieure au texte en vigueur : à faire renouveler. */
      aRenouveler: boolean;
    };

/** Version la plus récente du texte en vigueur pour un code, ou null. */
export function versionEnVigueur(
  textes: readonly TexteEnVigueur[],
  code: CodeConsentement,
): number | null {
  const versions = textes.filter((t) => t.code === code).map((t) => t.version);
  return versions.length ? Math.max(...versions) : null;
}

/**
 * État affiché dans l'en-tête de la fiche pour un code : le consentement le plus
 * récent fait foi. Une nouvelle version du texte signale « à renouveler » sans
 * invalider l'ancien consentement.
 */
export function etatConsentement(
  consentements: readonly ConsentementResume[],
  textes: readonly TexteEnVigueur[],
  code: CodeConsentement,
): EtatConsentement {
  const dernier = [...consentements]
    .filter((c) => c.texte.code === code)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (!dernier) {
    return { statut: "aucun" };
  }
  const enVigueur = versionEnVigueur(textes, code);
  const date =
    dernier.statut === "signe"
      ? (dernier.signeLe ?? null)
      : dernier.statut === "refuse"
        ? (dernier.refuseLe ?? null)
        : dernier.statut === "revoque"
          ? (dernier.revoqueLe ?? null)
          : null;
  return {
    statut: dernier.statut,
    version: dernier.texte.version,
    date,
    aRenouveler:
      dernier.statut === "signe" && enVigueur !== null && dernier.texte.version < enVigueur,
  };
}

/**
 * Codes pour lesquels un nouveau consentement peut être lancé : il existe un
 * texte en vigueur, aucun consentement n'est en attente de signature, et le
 * dernier consentement signé ne porte pas déjà sur la version en vigueur.
 */
export function codesProposables(
  consentements: readonly ConsentementResume[],
  textes: readonly TexteEnVigueur[],
): CodeConsentement[] {
  return CODES_CONSENTEMENT.filter((code) => {
    const version = versionEnVigueur(textes, code);
    if (version === null) {
      return false;
    }
    const etat = etatConsentement(consentements, textes, code);
    if (etat.statut === "a_signer") {
      return false;
    }
    return !(etat.statut === "signe" && etat.version === version);
  });
}

/** Libellé court de l'état, pour l'en-tête. */
export function libelleEtat(etat: EtatConsentement): string {
  switch (etat.statut) {
    case "aucun":
      return "Aucun consentement";
    case "a_signer":
      return `À signer · v${etat.version}`;
    case "signe":
      return `Signé · v${etat.version}${etat.aRenouveler ? " · à renouveler" : ""}`;
    case "refuse":
      return `Refusé · v${etat.version}`;
    case "revoque":
      return `Révoqué · v${etat.version}`;
  }
}
