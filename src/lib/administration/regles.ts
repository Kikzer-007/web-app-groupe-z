import { z } from "zod";
import {
  estPermission,
  PERMISSIONS_INDIVIDUELLES,
  type Permission,
  type PermissionEntite,
} from "@/lib/authz/permissions";

/**
 * Règles métier de l'administration des collaborateurs. Fonctions pures,
 * testées dans tests/unit/administration.test.ts ; appliquées par les Server
 * Actions avant toute écriture (la base impose en plus RLS et audit).
 */

export const schemaCompte = z.object({
  utilisateurId: z.string().min(1),
  /** Codes des rôles attribués ; vide : compte en attente. */
  roles: z.array(z.string().regex(/^[a-z][a-z_]{1,39}$/)).max(20),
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
 * Un administrateur ne peut ni désactiver son propre compte ni se retirer le
 * droit d'administrer les collaborateurs : il se verrouillerait hors de
 * l'application. `permissionsApres` : ses permissions effectives si le
 * changement était appliqué (décidé par permission, jamais par nom de rôle).
 */
export function verifierChangementCompte(
  acteurId: string,
  changement: ChangementCompte,
  permissionsApres: readonly string[],
): RefusAdministration | null {
  if (changement.utilisateurId === acteurId) {
    if (!changement.actif) {
      return "propre_compte_desactive";
    }
    if (!permissionsApres.includes("utilisateur.gerer")) {
      return "propre_role_retire";
    }
  }
  return null;
}

/**
 * Une permission individuelle doit être accordable à l'unité (pas nLPD, pas
 * d'entité) et ne pas être déjà portée par l'un des rôles du collaborateur.
 */
export function verifierPermissionIndividuelle(
  permissionsDesRoles: readonly string[],
  permission: Permission,
): RefusAdministration | null {
  if (!(PERMISSIONS_INDIVIDUELLES as readonly string[]).includes(permission)) {
    return "permission_non_accordable";
  }
  if (permissionsDesRoles.includes(permission)) {
    return "permission_deja_dans_le_role";
  }
  return null;
}

/** Permissions encore accordables à un collaborateur, hors celles de ses rôles et déjà accordées. */
export function permissionsAccordables(
  permissionsDesRoles: readonly string[],
  dejaAccordees: readonly string[],
): Exclude<Permission, PermissionEntite>[] {
  return PERMISSIONS_INDIVIDUELLES.filter(
    (p) =>
      verifierPermissionIndividuelle(permissionsDesRoles, p) === null && !dejaAccordees.includes(p),
  );
}

export const MESSAGES_REFUS: Readonly<Record<RefusAdministration, string>> = {
  propre_compte_desactive: "Vous ne pouvez pas désactiver votre propre compte.",
  propre_role_retire: "Vous ne pouvez pas vous retirer le droit d'administrer les collaborateurs.",
  permission_non_accordable: "Cette permission ne peut pas être accordée individuellement.",
  permission_deja_dans_le_role: "Un rôle du collaborateur porte déjà cette permission.",
};
