import type { EntiteCode, RoleCode } from "@/generated/prisma/enums";
import { entiteDePermission, estPermissionEntite, MATRICE, type Permission } from "./permissions";

/** Ce que le décideur a besoin de savoir d'un acteur. */
export type Acteur = {
  actif: boolean;
  role: RoleCode | null;
  entites: readonly EntiteCode[];
  /** Permissions accordées individuellement, en plus du rôle (table permission_utilisateur). */
  permissionsSupplementaires?: readonly Permission[];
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
  if (!acteur.role) {
    return { ok: false, raison: "sans_role" };
  }
  if (estPermissionEntite(permission)) {
    return acteur.entites.includes(entiteDePermission(permission))
      ? { ok: true }
      : { ok: false, raison: "entite_non_autorisee" };
  }
  return MATRICE[acteur.role].includes(permission) ||
    (acteur.permissionsSupplementaires?.includes(permission) ?? false)
    ? { ok: true }
    : { ok: false, raison: "permission_absente" };
}

/**
 * Toutes les permissions effectives d'un acteur (rôle + individuelles), hors
 * entités. Posées dans le contexte RLS (`app.permissions`) pour que la base
 * applique elle-même les règles de sensibilité et nLPD.
 */
export function permissionsEffectives(acteur: Acteur): Permission[] {
  if (!acteur.actif || !acteur.role) {
    return [];
  }
  return [
    ...new Set([...MATRICE[acteur.role], ...(acteur.permissionsSupplementaires ?? [])]),
  ].sort();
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
