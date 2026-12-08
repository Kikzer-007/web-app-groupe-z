import { z } from "zod";
import { normaliserEmail, normaliserTexte } from "./normaliser";

/**
 * Contrôle des doublons à la saisie (docs/plans/phase-1.md § 8). La base
 * fournit les fiches candidates ; cette fonction pure dit pourquoi chacune
 * ressemble à la saisie et si la création doit être bloquée.
 */

export type SaisieDoublons = {
  type: "personne" | "societe";
  ide?: string | null;
  email?: string | null;
  nomFamille?: string | null;
  dateNaissance?: string | null;
  raisonSociale?: string | null;
  exclureId?: string | null;
};

export type FicheCandidate = {
  id: string;
  numeroGroupe: string;
  nom: string;
  statut: string;
  ide: string | null;
  email: string | null;
  nomFamille: string | null;
  /** AAAA-MM-JJ */
  dateNaissance: string | null;
  raisonSociale: string | null;
  /** Similarité trigramme (0..1) entre raisons sociales normalisées, calculée en SQL. */
  similariteRaisonSociale: number | null;
};

export type RaisonDoublon = "ide" | "email" | "nom_date_naissance" | "raison_sociale";

export type CandidatDoublon = {
  id: string;
  numeroGroupe: string;
  nom: string;
  raisons: RaisonDoublon[];
  bloquant: boolean;
};

export const SEUIL_RAISON_SOCIALE = 0.85;

export const LIBELLES_RAISON_DOUBLON: Readonly<Record<RaisonDoublon, string>> = {
  ide: "même numéro IDE",
  email: "même adresse e-mail",
  nom_date_naissance: "même nom et même date de naissance",
  raison_sociale: "raison sociale très proche",
};

/** Vrai si la saisie contient au moins un critère permettant de chercher des doublons. */
export function saisieSuffisante(saisie: SaisieDoublons): boolean {
  return Boolean(
    saisie.ide ||
    saisie.email ||
    (saisie.type === "personne" && saisie.nomFamille && saisie.dateNaissance) ||
    (saisie.type === "societe" && saisie.raisonSociale && saisie.raisonSociale.trim().length >= 3),
  );
}

export function evaluerDoublons(
  saisie: SaisieDoublons,
  candidats: readonly FicheCandidate[],
): CandidatDoublon[] {
  const email = saisie.email ? normaliserEmail(saisie.email) : null;
  const nomFamille = saisie.nomFamille ? normaliserTexte(saisie.nomFamille) : null;
  const resultat: CandidatDoublon[] = [];
  for (const c of candidats) {
    if (c.statut === "efface") continue;
    const raisons: RaisonDoublon[] = [];
    if (saisie.ide && c.ide && saisie.ide === c.ide) raisons.push("ide");
    if (email && c.email && normaliserEmail(c.email) === email) raisons.push("email");
    if (
      saisie.type === "personne" &&
      nomFamille &&
      saisie.dateNaissance &&
      c.nomFamille &&
      c.dateNaissance === saisie.dateNaissance &&
      normaliserTexte(c.nomFamille) === nomFamille
    ) {
      raisons.push("nom_date_naissance");
    }
    if (
      saisie.type === "societe" &&
      saisie.raisonSociale &&
      c.raisonSociale &&
      (c.similariteRaisonSociale ?? 0) >= SEUIL_RAISON_SOCIALE
    ) {
      raisons.push("raison_sociale");
    }
    if (raisons.length > 0) {
      resultat.push({
        id: c.id,
        numeroGroupe: c.numeroGroupe,
        nom: c.nom,
        raisons,
        bloquant: raisons.includes("ide"),
      });
    }
  }
  return resultat.sort(
    (a, b) => Number(b.bloquant) - Number(a.bloquant) || b.raisons.length - a.raisons.length,
  );
}

/** Saisie partielle envoyée par le formulaire pendant la frappe (validée côté serveur). */
export const schemaSaisieDoublons = z.object({
  type: z.enum(["personne", "societe"]),
  ide: z.string().trim().max(20).nullish(),
  email: z.string().trim().max(254).nullish(),
  nomFamille: z.string().trim().max(80).nullish(),
  dateNaissance: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  raisonSociale: z.string().trim().max(160).nullish(),
  /** Fiche à ignorer (modification d'un client existant). */
  exclureId: z.uuid().nullish(),
});
