import { z } from "zod";
import type { Perimetre } from "@/generated/prisma/enums";
import { estReserveeSuperAdmin, ORDRE_PERIMETRES } from "@/lib/authz/decider";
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
  | "permission_deja_dans_le_role"
  | "cible_super_admin"
  | "reserve_super_admin"
  | "permission_non_detenue"
  | "perimetre_trop_large";

/** Ce que les règles d'attribution savent de l'acteur (ses droits effectifs). */
export type ActeurAttribution = {
  superAdmin: boolean;
  permissions: readonly string[];
  /** Périmètres hors défaut ; module absent : « entite ». */
  perimetres: Readonly<Record<string, Perimetre>>;
};

export type Attribution =
  | { type: "role" }
  | { type: "entite" }
  | { type: "octroi"; permission: string }
  | { type: "restriction"; permission: string }
  | { type: "lever_restriction"; permission: string }
  | { type: "perimetre"; module: string; perimetre: Perimetre }
  | { type: "gerer_roles" }
  | { type: "activer_module" }
  | { type: "statut_super_admin" };

/**
 * Règles d'attribution (FMS lot 0, § 3.3 ; D5). La base applique les mêmes en
 * RLS (migration 20261215075343_super_admin) : un appel direct ne les
 * contourne pas.
 *
 * - Rôles, modules et statut : super-administrateur seulement.
 * - Personne d'autre qu'un super-administrateur ne touche à la fiche d'un
 *   super-administrateur.
 * - Octroi : une permission que l'on détient soi-même, jamais une permission
 *   réservée. Lever une restriction rend la permission : même règle.
 * - Restriction, rôle existant, entité : toujours possibles.
 * - Périmètre : pas plus large que le sien pour ce module.
 */
export function peutAttribuer(
  acteur: ActeurAttribution,
  cible: { superAdmin: boolean } | null,
  attribution: Attribution,
): RefusAdministration | null {
  if (cible?.superAdmin && !acteur.superAdmin) {
    return "cible_super_admin";
  }
  switch (attribution.type) {
    case "gerer_roles":
    case "activer_module":
    case "statut_super_admin":
      return acteur.superAdmin ? null : "reserve_super_admin";
    case "octroi":
      if (estReserveeSuperAdmin(attribution.permission)) {
        return "permission_non_accordable";
      }
      return acteur.superAdmin || acteur.permissions.includes(attribution.permission)
        ? null
        : "permission_non_detenue";
    case "lever_restriction":
      return acteur.superAdmin || acteur.permissions.includes(attribution.permission)
        ? null
        : "permission_non_detenue";
    case "perimetre": {
      if (acteur.superAdmin) {
        return null;
      }
      const sien = acteur.perimetres[attribution.module] ?? "entite";
      // ORDRE_PERIMETRES va du plus large au plus étroit.
      return ORDRE_PERIMETRES.indexOf(attribution.perimetre) < ORDRE_PERIMETRES.indexOf(sien)
        ? "perimetre_trop_large"
        : null;
    }
    case "restriction":
    case "role":
    case "entite":
      return null;
  }
}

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
  if (
    !(PERMISSIONS_INDIVIDUELLES as readonly string[]).includes(permission) ||
    estReserveeSuperAdmin(permission)
  ) {
    return "permission_non_accordable";
  }
  if (permissionsDesRoles.includes(permission)) {
    return "permission_deja_dans_le_role";
  }
  return null;
}

/**
 * Permissions encore accordables à un collaborateur par cet acteur : hors
 * celles de ses rôles et déjà accordées, et dans la limite de peutAttribuer.
 */
export function permissionsAccordables(
  permissionsDesRoles: readonly string[],
  dejaAccordees: readonly string[],
  acteur: ActeurAttribution,
): Exclude<Permission, PermissionEntite>[] {
  return PERMISSIONS_INDIVIDUELLES.filter(
    (p) =>
      verifierPermissionIndividuelle(permissionsDesRoles, p) === null &&
      !dejaAccordees.includes(p) &&
      peutAttribuer(acteur, null, { type: "octroi", permission: p }) === null,
  );
}

export const MESSAGES_REFUS: Readonly<Record<RefusAdministration, string>> = {
  propre_compte_desactive: "Vous ne pouvez pas désactiver votre propre compte.",
  propre_role_retire: "Vous ne pouvez pas vous retirer le droit d'administrer les collaborateurs.",
  permission_non_accordable: "Cette permission ne peut pas être accordée individuellement.",
  permission_deja_dans_le_role: "Un rôle du collaborateur porte déjà cette permission.",
  cible_super_admin: "Seul un super-administrateur peut modifier un super-administrateur.",
  reserve_super_admin: "Réservé au super-administrateur.",
  permission_non_detenue: "Vous ne pouvez accorder qu'une permission que vous détenez vous-même.",
  perimetre_trop_large: "Vous ne pouvez pas accorder un périmètre plus large que le vôtre.",
};
