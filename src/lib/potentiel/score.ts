import type { EntiteCode } from "@/generated/prisma/enums";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";
import {
  PERTINENCE_MINIMALE,
  ponderations,
  SEUILS_NIVEAU,
  type Pertinence,
  type ProfilClient,
} from "./parametres";

/**
 * Score « potentiel groupe » d'un client (phase 3, étape 7) : services
 * détenus sur l'ensemble des services pertinents pour son profil, services
 * manquants (avec les opportunités déjà ouvertes), niveau. Fonction pure,
 * testée unitairement ; les pondérations sont dans `parametres.ts`.
 */

export const NIVEAUX = ["faible", "moyen", "eleve"] as const;
export type Niveau = (typeof NIVEAUX)[number];
export const LIBELLES_NIVEAU: Readonly<Record<Niveau, string>> = {
  faible: "Potentiel faible",
  moyen: "Potentiel moyen",
  eleve: "Potentiel élevé",
};

export type RelationEntite = {
  entite: EntiteCode;
  statut: "souhaite" | "actif" | "termine";
  services: readonly string[];
};

export type OpportuniteOuverte = { entite: EntiteCode; service: string };

export type ServiceScore = {
  entite: EntiteCode;
  code: string;
  libelle: string;
  pertinence: Pertinence;
  /** Une opportunité ouverte vise déjà ce service. */
  enCours: boolean;
};

export type Potentiel = {
  detenus: ServiceScore[];
  manquants: ServiceScore[];
  /** Services détenus et pertinents / services pertinents. */
  score: { detenus: number; pertinents: number };
  niveau: Niveau;
  libelle: string;
};

const ENTITES: readonly EntiteCode[] = ["courtage", "fiduciaire", "informatique"];

export function calculerPotentiel(
  profil: ProfilClient,
  relations: readonly RelationEntite[],
  opportunites: readonly OpportuniteOuverte[] = [],
): Potentiel {
  const table = ponderations(profil);
  const actifs = new Set(
    relations
      .filter((r) => r.statut === "actif")
      .flatMap((r) => r.services.map((s) => `${r.entite}:${s}`)),
  );
  const visees = new Set(opportunites.map((o) => `${o.entite}:${o.service}`));
  const detenus: ServiceScore[] = [];
  const manquants: ServiceScore[] = [];
  for (const entite of ENTITES) {
    for (const service of SERVICES_PAR_ENTITE[entite]) {
      const cle = `${entite}:${service.code}` as const;
      const pertinence: Pertinence = table[cle] ?? 0;
      const element = {
        entite,
        code: service.code,
        libelle: service.libelle,
        pertinence,
        enCours: visees.has(cle),
      };
      if (actifs.has(cle)) {
        detenus.push(element);
      } else if (pertinence >= PERTINENCE_MINIMALE) {
        manquants.push(element);
      }
    }
  }
  const pertinents = detenus.filter((d) => d.pertinence >= PERTINENCE_MINIMALE).length;
  const score = { detenus: pertinents, pertinents: pertinents + manquants.length };
  const niveau: Niveau =
    manquants.length >= SEUILS_NIVEAU.eleve
      ? "eleve"
      : manquants.length >= SEUILS_NIVEAU.moyen
        ? "moyen"
        : "faible";
  return {
    detenus,
    manquants: [...manquants].sort((a, b) => b.pertinence - a.pertinence),
    score,
    niveau,
    libelle: `Potentiel groupe : ${score.detenus} / ${score.pertinents}`,
  };
}

/** Vrai si le client mérite le filtre « potentiel élevé » de la liste. */
export function estPotentielEleve(
  profil: ProfilClient,
  relations: readonly RelationEntite[],
): boolean {
  return calculerPotentiel(profil, relations).niveau === "eleve";
}
