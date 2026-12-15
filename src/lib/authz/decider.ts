import type { EntiteCode, Perimetre } from "@/generated/prisma/enums";
import { CATALOGUE_PERMISSIONS, type CodeModule } from "./catalogue";
import {
  ENTITES,
  entiteDePermission,
  estPermission,
  estPermissionEntite,
  PERIMETRES_DE_DEPART,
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
  /** Périmètres du rôle par module ; module absent : « entite ». */
  perimetres?: readonly PerimetreModule[];
};

export type PerimetreModule = { module: string; perimetre: Perimetre };

export type EntreeDroits = {
  actif: boolean;
  roles: readonly RoleCharge[];
  /** Permissions accordées individuellement (octrois). */
  octrois: readonly string[];
  /** Permissions retirées individuellement, quels que soient les rôles (D5). */
  restrictions?: readonly string[];
  /** Entités ajoutées à l'utilisateur en plus de celles de ses rôles (GU-1). */
  entitesAjoutees?: readonly EntiteCode[];
  /** Périmètres individuels : priment sur ceux des rôles. */
  perimetres?: readonly PerimetreModule[];
  /** Codes des modules désactivés : leurs permissions sont retirées à tous. */
  modulesInactifs?: readonly string[];
  /** Statut de super-administrateur (`utilisateur.super_admin`, étape 0.4). */
  superAdmin?: boolean;
};

/** Droits effectifs d'un utilisateur. */
export type Droits = {
  /** Codes des rôles actifs. */
  roles: string[];
  permissions: Permission[];
  entites: EntiteCode[];
  /** Périmètres différents de « entite » (valeur par défaut), par module. */
  perimetres: Record<string, Perimetre>;
  /** Super-administrateur (statut de la fiche, compte actif). */
  superAdmin: boolean;
};

/**
 * Modules dont le super-administrateur reçoit toutes les permissions : ceux
 * de l'administration des accès, pas ceux des données clients (séparation des
 * tâches, comme pour l'administrateur ; nLPD inchangée).
 */
export const MODULES_SUPER_ADMIN: readonly CodeModule[] = ["administration", "journal", "regles"];

/** Permissions données par le statut de super-administrateur. */
export const PERMISSIONS_SUPER_ADMIN: readonly Permission[] = (
  Object.keys(CATALOGUE_PERMISSIONS) as (keyof typeof CATALOGUE_PERMISSIONS)[]
).filter((p) => MODULES_SUPER_ADMIN.includes(CATALOGUE_PERMISSIONS[p].module));

/** Une permission réservée (`role.gerer`) ne vient que du statut de super-administrateur. */
export function estReserveeSuperAdmin(permission: string): boolean {
  return estPermission(permission) && CATALOGUE_PERMISSIONS[permission].reserveeSuperAdmin;
}

/** Du plus large au plus étroit : plusieurs rôles, le plus large l'emporte. */
export const ORDRE_PERIMETRES: readonly Perimetre[] = [
  "tout",
  "entite",
  "equipe",
  "clients_attribues",
  "mandats_attribues",
  "propre",
];

const AUCUN_DROIT: Droits = {
  roles: [],
  permissions: [],
  entites: [],
  perimetres: {},
  superAdmin: false,
};

/**
 * Droits effectifs (FMS, lot 0, docs/plans/fms-lot-0.md § 3.2). Fonction pure.
 *
 * 1. Compte inactif ou sans rôle actif : aucun droit.
 * 2. Permissions = union des rôles actifs ∪ octrois − restrictions − modules
 *    désactivés. Une restriction n'est jamais levée par un rôle ni un octroi.
 * 3. Entités = union des entités des rôles ∪ entités ajoutées.
 * 4. Périmètre d'un module = le plus large des rôles (« entite » par défaut),
 *    sauf périmètre individuel, qui l'emporte.
 * 5. Super-administrateur (même sans rôle) : en plus, toutes les permissions
 *    de MODULES_SUPER_ADMIN et le périmètre « tout » sur l'administration.
 *    Une permission réservée ne vient que de ce statut, jamais d'un rôle ni
 *    d'un octroi.
 */
export function calculerDroits(entree: EntreeDroits): Droits {
  if (!entree.actif) {
    return AUCUN_DROIT;
  }
  const roles = entree.roles.filter((r) => r.actif);
  const superAdmin = entree.superAdmin === true;
  if (roles.length === 0 && !superAdmin) {
    return AUCUN_DROIT;
  }
  const restrictions = new Set(entree.restrictions ?? []);
  const inactifs = new Set(entree.modulesInactifs ?? []);
  const permissions = new Set<Permission>();
  const accordees = [...roles.flatMap((r) => r.permissions), ...entree.octrois].filter(
    (p) => !estReserveeSuperAdmin(p),
  );
  for (const p of [...accordees, ...(superAdmin ? PERMISSIONS_SUPER_ADMIN : [])]) {
    if (
      estPermission(p) &&
      !restrictions.has(p) &&
      !inactifs.has(CATALOGUE_PERMISSIONS[p].module)
    ) {
      permissions.add(p);
    }
  }
  const perimetres = calculerPerimetres(roles, entree.perimetres ?? []);
  if (superAdmin) {
    perimetres.administration = "tout";
  }
  const entites = new Set([...roles.flatMap((r) => r.entites), ...(entree.entitesAjoutees ?? [])]);
  return {
    roles: [...new Set(roles.map((r) => r.code))].sort(),
    permissions: [...permissions].sort(),
    entites: ENTITES.filter((e) => entites.has(e)),
    perimetres,
    superAdmin,
  };
}

function calculerPerimetres(
  roles: readonly RoleCharge[],
  individuels: readonly PerimetreModule[],
): Record<string, Perimetre> {
  const rang = (p: Perimetre) => ORDRE_PERIMETRES.indexOf(p);
  const modules = new Set([
    ...roles.flatMap((r) => (r.perimetres ?? []).map((p) => p.module)),
    ...individuels.map((p) => p.module),
  ]);
  const resultat: Record<string, Perimetre> = {};
  for (const code of [...modules].sort()) {
    const individuel = individuels.find((p) => p.module === code);
    let perimetre: Perimetre;
    if (individuel) {
      perimetre = individuel.perimetre;
    } else {
      // Un rôle sans ligne pour ce module compte pour « entite ».
      perimetre = roles
        .map((r) => r.perimetres?.find((p) => p.module === code)?.perimetre ?? "entite")
        .reduce((a, b) => (rang(a) <= rang(b) ? a : b));
    }
    if (perimetre !== "entite") {
      resultat[code] = perimetre;
    }
  }
  return resultat;
}

/** Ce que le décideur a besoin de savoir d'un acteur. */
export type Acteur = {
  actif: boolean;
  roles: readonly string[];
  entites: readonly EntiteCode[];
  /** Permissions effectives (calculerDroits). */
  permissions: readonly Permission[];
  /** Périmètres hors défaut (calculerDroits) ; absent : « entite » partout. */
  perimetres?: Readonly<Record<string, Perimetre>>;
  superAdmin?: boolean;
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
  if (acteur.roles.length === 0 && !acteur.superAdmin) {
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
    roles: [
      {
        code: role,
        actif: true,
        permissions: ROLES_DE_DEPART[role],
        entites,
        perimetres: PERIMETRES_DE_DEPART[role],
      },
    ],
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
