import type { EntiteCode } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { ONGLETS, type Onglet } from "./schema-fiche";

/**
 * Groupes d'onglets de la fiche client (refonte UX) : 5 onglets principaux au
 * lieu de 11. L'URL garde l'onglet fin (`?onglet=taches`) ; le groupe s'en déduit.
 */
export const GROUPES_ONGLETS = [
  { code: "apercu", libelle: "Aperçu", onglets: ["apercu"] },
  { code: "services", libelle: "Services", onglets: ["courtage", "fiduciaire", "informatique"] },
  {
    code: "activite",
    libelle: "Activité",
    onglets: ["historique", "taches", "demandes", "evenements"],
  },
  { code: "documents", libelle: "Documents", onglets: ["documents", "pieces"] },
  { code: "confidentialite", libelle: "Confidentialité", onglets: ["acces", "consentements"] },
] as const satisfies readonly { code: string; libelle: string; onglets: readonly Onglet[] }[];

export type GroupeOnglets = { code: string; libelle: string; onglets: Onglet[] };

/** Onglet visible : un onglet d'entité n'apparaît que pour les entités de l'utilisateur. */
export function ongletVisible(onglet: Onglet, entites: readonly EntiteCode[]): boolean {
  return !(onglet in ENTITES_UI) || entites.includes(onglet as EntiteCode);
}

/** Groupes visibles et leurs onglets visibles (un groupe vide disparaît). */
export function groupesVisibles(entites: readonly EntiteCode[]): GroupeOnglets[] {
  return GROUPES_ONGLETS.map((g) => ({
    code: g.code,
    libelle: g.libelle,
    onglets: g.onglets.filter((o) => ongletVisible(o, entites)),
  })).filter((g) => g.onglets.length > 0);
}

/** Groupe d'un onglet fin. */
export function groupeDe(onglet: Onglet): string {
  return GROUPES_ONGLETS.find((g) => (g.onglets as readonly Onglet[]).includes(onglet))!.code;
}

/** Garde-fou : chaque onglet appartient à exactement un groupe. */
export const TOUS_LES_ONGLETS_GROUPES = ONGLETS.every(
  (o) => GROUPES_ONGLETS.filter((g) => (g.onglets as readonly Onglet[]).includes(o)).length === 1,
);
