import type { EntiteCode } from "@/generated/prisma/enums";
import {
  ENTITES,
  entiteDePermission,
  estPermission,
  estPermissionEntite,
  ROLES_DE_DEPART,
  type CodeRoleDepart,
  type Permission,
} from "./permissions";

/**
 * Rôle tel que chargé depuis la base (`role`, `role_permission`,
 * `role_entite`). Les permissions inconnues du catalogue sont ignorées.
 */
export type RoleCharge = {
  code: string;
  actif: boolean;
  permissions: readonly string[];
  entites: readonly EntiteCode[];
};

export type EntreeDroits = {
  actif: boolean;
  roles: readonly RoleCharge[];
  /** Permissions accordées individuellement (table permission_utilisateur). */
  octrois: readonly string[];
};

/** Droits effectifs d'un utilisateur. */
export type Droits = {
  /** Codes des rôles actifs. */
  roles: string[];
  permissions: Permission[];
  entites: EntiteCode[];
};

/**
 * Droits effectifs (FMS, lot 0, étape 0.2) : union des permissions et des
 * entités des rôles actifs, plus les octrois individuels. Compte inactif :
 * aucun droit. Fonction pure ; restrictions, entités ajoutées et périmètres
 * arrivent à l'étape 0.3.
 */
export function calculerDroits(entree: EntreeDroits): Droits {
  if (!entree.actif) {
    return { roles: [], permissions: [], entites: [] };
  }
  const roles = entree.roles.filter((r) => r.actif);
  if (roles.length === 0) {
    return { roles: [], permissions: [], entites: [] };
  }
  const permissions = new Set<Permission>();
  for (const p of [...roles.flatMap((r) => r.permissions), ...entree.octrois]) {
    if (estPermission(p)) {
      permissions.add(p);
    }
  }
  const entites = new Set(roles.flatMap((r) => r.entites));
  return {
    roles: [...new Set(roles.map((r) => r.code))].sort(),
    permissions: [...permissions].sort(),
    entites: ENTITES.filter((e) => entites.has(e)),
  };
}

/** Ce que le décideur a besoin de savoir d'un acteur. */
export type Acteur = {
  actif: boolean;
  roles: readonly string[];
  entites: readonly EntiteCode[];
  /** Permissions effectives (calculerDroits). */
  permissions: readonly Permission[];
};

export type Decision =
  | { ok: true }
  | {
      ok: false;
      raison: "compte_inactif" | "sans_role" | "entite_non_autorisee" | "permission_absente";
    };

/**
 * Décide si un acteur détient une permission. Fonction pure : la seule source
 * de vérité du contrôle d'accès côté application (la base applique en plus RLS).
 */
export function decider(acteur: Acteur, permission: Permission): Decision {
  if (!acteur.actif) {
    return { ok: false, raison: "compte_inactif" };
  }
  if (acteur.roles.length === 0) {
    return { ok: false, raison: "sans_role" };
  }
  if (estPermissionEntite(permission)) {
    return acteur.entites.includes(entiteDePermission(permission))
      ? { ok: true }
      : { ok: false, raison: "entite_non_autorisee" };
  }
  return acteur.permissions.includes(permission)
    ? { ok: true }
    : { ok: false, raison: "permission_absente" };
}

/** Vrai si toutes les permissions sont accordées. */
export function deciderToutes(acteur: Acteur, permissions: readonly Permission[]): Decision {
  for (const p of permissions) {
    const d = decider(acteur, p);
    if (!d.ok) {
      return d;
    }
  }
  return { ok: true };
}

/**
 * Acteur doté d'un rôle de départ (seed, tests, menus de démonstration),
 * calculé par les mêmes règles que les droits chargés de la base.
 */
export function acteurDeDepart(
  role: CodeRoleDepart,
  entites: readonly EntiteCode[],
  options: { actif?: boolean; octrois?: readonly string[] } = {},
): Acteur & Droits {
  const actif = options.actif ?? true;
  const droits = calculerDroits({
    actif,
    roles: [{ code: role, actif: true, permissions: ROLES_DE_DEPART[role], entites }],
    octrois: options.octrois ?? [],
  });
  return { actif, ...droits };
}

/** Permissions d'un rôle de départ, plus des octrois (seed et tests). */
export function permissionsEffectives(entree: {
  actif: boolean;
  role: CodeRoleDepart | null;
  entites: readonly EntiteCode[];
  permissionsSupplementaires?: readonly string[];
}): Permission[] {
  if (!entree.role) {
    return [];
  }
  return acteurDeDepart(entree.role, entree.entites, {
    actif: entree.actif,
    octrois: entree.permissionsSupplementaires,
  }).permissions;
}
