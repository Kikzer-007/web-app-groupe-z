import type { EffetPermission, EntiteCode, Perimetre } from "@/generated/prisma/enums";
import { calculerDroits, type Droits, type RoleCharge } from "./decider";

/**
 * Sélection Prisma de ce qu'il faut lire d'un utilisateur pour calculer ses
 * droits : ses rôles (permissions, entités, périmètres), ses octrois et
 * restrictions, ses entités ajoutées et ses périmètres individuels.
 */
export const SELECTION_DROITS = {
  actif: true,
  superAdmin: true,
  roles: {
    select: {
      role: {
        select: {
          code: true,
          libelle: true,
          actif: true,
          permissions: { select: { permission: true } },
          entites: { select: { entite: { select: { code: true } } } },
          perimetres: { select: { module: true, perimetre: true } },
        },
      },
    },
  },
  permissions: { select: { permission: true, effet: true } },
  entitesAjoutees: { select: { entite: { select: { code: true } } } },
  perimetres: { select: { module: true, perimetre: true } },
} as const;

/** Forme lue avec SELECTION_DROITS. */
export type FicheDroits = {
  actif: boolean;
  superAdmin?: boolean;
  roles: readonly {
    role: {
      code: string;
      libelle: string;
      actif: boolean;
      permissions: readonly { permission: string }[];
      entites: readonly { entite: { code: EntiteCode } }[];
      perimetres?: readonly { module: string; perimetre: Perimetre }[];
    };
  }[];
  permissions: readonly { permission: string; effet?: EffetPermission }[];
  entitesAjoutees?: readonly { entite: { code: EntiteCode } }[];
  perimetres?: readonly { module: string; perimetre: Perimetre }[];
};

/** Rôles tels que chargés, prêts pour calculerDroits. */
export function rolesCharges(fiche: FicheDroits): RoleCharge[] {
  return fiche.roles.map(({ role }) => ({
    code: role.code,
    actif: role.actif,
    permissions: role.permissions.map((p) => p.permission),
    entites: role.entites.map((e) => e.entite.code),
    perimetres: role.perimetres ?? [],
  }));
}

/** Permissions individuelles d'un effet donné (une ligne sans effet est un octroi). */
export function permissionsIndividuelles(
  fiche: Pick<FicheDroits, "permissions">,
  effet: EffetPermission,
): string[] {
  return fiche.permissions.filter((p) => (p.effet ?? "octroi") === effet).map((p) => p.permission);
}

/**
 * Droits effectifs d'une fiche lue avec SELECTION_DROITS. `modulesInactifs` :
 * codes des modules désactivés pour l'organisation (table `module`).
 */
export function droitsDeFiche(fiche: FicheDroits, modulesInactifs: readonly string[] = []): Droits {
  return calculerDroits({
    actif: fiche.actif,
    roles: rolesCharges(fiche),
    octrois: permissionsIndividuelles(fiche, "octroi"),
    restrictions: permissionsIndividuelles(fiche, "restriction"),
    entitesAjoutees: (fiche.entitesAjoutees ?? []).map((e) => e.entite.code),
    perimetres: fiche.perimetres ?? [],
    modulesInactifs,
    superAdmin: fiche.superAdmin === true,
  });
}
