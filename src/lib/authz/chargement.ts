import type { EntiteCode } from "@/generated/prisma/enums";
import { calculerDroits, type Droits, type RoleCharge } from "./decider";

/**
 * Sélection Prisma de ce qu'il faut lire d'un utilisateur pour calculer ses
 * droits : ses rôles (avec permissions et entités) et ses octrois individuels.
 */
export const SELECTION_DROITS = {
  actif: true,
  roles: {
    select: {
      role: {
        select: {
          code: true,
          libelle: true,
          actif: true,
          permissions: { select: { permission: true } },
          entites: { select: { entite: { select: { code: true } } } },
        },
      },
    },
  },
  permissions: { select: { permission: true } },
} as const;

/** Forme lue avec SELECTION_DROITS. */
export type FicheDroits = {
  actif: boolean;
  roles: readonly {
    role: {
      code: string;
      libelle: string;
      actif: boolean;
      permissions: readonly { permission: string }[];
      entites: readonly { entite: { code: EntiteCode } }[];
    };
  }[];
  permissions: readonly { permission: string }[];
};

/** Rôles tels que chargés, prêts pour calculerDroits. */
export function rolesCharges(fiche: FicheDroits): RoleCharge[] {
  return fiche.roles.map(({ role }) => ({
    code: role.code,
    actif: role.actif,
    permissions: role.permissions.map((p) => p.permission),
    entites: role.entites.map((e) => e.entite.code),
  }));
}

/** Droits effectifs d'une fiche lue avec SELECTION_DROITS. */
export function droitsDeFiche(fiche: FicheDroits): Droits {
  return calculerDroits({
    actif: fiche.actif,
    roles: rolesCharges(fiche),
    octrois: fiche.permissions.map((p) => p.permission),
  });
}
