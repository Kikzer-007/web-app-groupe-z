import { z } from "zod";
import type { RoleCode } from "@/generated/prisma/enums";
import {
  estPermission,
  MATRICE,
  PERMISSIONS_INDIVIDUELLES,
  type Permission,
  type PermissionEntite,
} from "@/lib/authz/permissions";

/**
 * Règles métier de l'administration des collaborateurs. Fonctions pures,
 * testées dans tests/unit/administration.test.ts ; appliquées par les Server
 * Actions avant toute écriture (la base impose en plus RLS et audit).
 */

export const ROLES: readonly RoleCode[] = [
  "courtier",
  "fiduciaire",
  "informaticien",
  "back_office",
  "direction",
  "administrateur",
];

export const schemaCompte = z.object({
  utilisateurId: z.string().min(1),
  role: z.enum(ROLES).nullable(),
  actif: z.boolean(),
});
export type ChangementCompte = z.infer<typeof schemaCompte>;

export const schemaPermissionIndividuelle = z.object({
  utilisateurId: z.string().min(1),
  permission: z.string().refine(estPermission, "Permission inconnue"),
  motif: z
    .string()
    .trim()
    .min(3, "Indiquez le motif (3 caractères au moins)")
    .max(500, "Motif trop long (500 caractères au plus)"),
});

export type RefusAdministration =
  | "propre_compte_desactive"
  | "propre_role_retire"
  | "permission_non_accordable"
  | "permission_deja_dans_le_role";

/**
 * Un administrateur ne peut ni désactiver son propre compte ni se retirer son
 * rôle : il se verrouillerait hors de l'application.
 */
export function verifierChangementCompte(
  acteurId: string,
  changement: ChangementCompte,
): RefusAdministration | null {
  if (changement.utilisateurId === acteurId) {
    if (!changement.actif) {
      return "propre_compte_desactive";
    }
    if (changement.role !== "administrateur") {
      return "propre_role_retire";
    }
  }
  return null;
}

/**
 * Une permission individuelle doit être accordable à l'unité (pas nLPD, pas
 * d'entité) et ne pas être déjà portée par le rôle du collaborateur.
 */
export function verifierPermissionIndividuelle(
  role: RoleCode | null,
  permission: Permission,
): RefusAdministration | null {
  if (!(PERMISSIONS_INDIVIDUELLES as readonly string[]).includes(permission)) {
    return "permission_non_accordable";
  }
  if (role && MATRICE[role].includes(permission)) {
    return "permission_deja_dans_le_role";
  }
  return null;
}

/** Permissions encore accordables à un collaborateur, hors celles de son rôle et déjà accordées. */
export function permissionsAccordables(
  role: RoleCode | null,
  dejaAccordees: readonly string[],
): Exclude<Permission, PermissionEntite>[] {
  return PERMISSIONS_INDIVIDUELLES.filter(
    (p) => verifierPermissionIndividuelle(role, p) === null && !dejaAccordees.includes(p),
  );
}

export const MESSAGES_REFUS: Readonly<Record<RefusAdministration, string>> = {
  propre_compte_desactive: "Vous ne pouvez pas désactiver votre propre compte.",
  propre_role_retire: "Vous ne pouvez pas retirer votre propre rôle d'administrateur.",
  permission_non_accordable: "Cette permission ne peut pas être accordée individuellement.",
  permission_deja_dans_le_role: "Le rôle du collaborateur porte déjà cette permission.",
};
