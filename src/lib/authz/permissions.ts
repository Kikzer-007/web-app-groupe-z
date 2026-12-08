import type { EntiteCode, RoleCode } from "@/generated/prisma/enums";

/**
 * Permissions de la web-app. Union fermée : une permission inconnue est une
 * erreur de compilation. Les permissions `sensibilite.*` sont réservées pour les
 * documents et champs santé, salaire et fiscal (phases suivantes) ; aucun rôle
 * ne les détient en phase 0.
 */
export type PermissionEntite = `entite.${EntiteCode}.acceder`;

export type Permission =
  | PermissionEntite
  | "client.lire"
  | "client.ecrire"
  | "client.supprimer"
  | "utilisateur.lire"
  | "utilisateur.gerer"
  | "role.gerer"
  | "audit.lire"
  | "audit.lire_tout"
  | "sensibilite.sante.lire"
  | "sensibilite.salaire.lire"
  | "sensibilite.fiscal.lire";

export const ENTITES: readonly EntiteCode[] = ["courtage", "fiduciaire", "informatique"];

export function permissionEntite(code: EntiteCode): PermissionEntite {
  return `entite.${code}.acceder`;
}

export function estPermissionEntite(p: Permission): p is PermissionEntite {
  return p.startsWith("entite.") && p.endsWith(".acceder");
}

export function entiteDePermission(p: PermissionEntite): EntiteCode {
  return p.slice("entite.".length, -".acceder".length) as EntiteCode;
}

/**
 * Matrice rôle → permissions (hors accès aux entités, qui découle de
 * `role_entite` en base et de `UtilisateurConnecte.entites`).
 *
 * Validée avec le client (docs/questions.md Q2) :
 * - rôles opérationnels : fiche client du groupe en lecture et écriture ;
 * - back-office : les trois entités, écriture des données groupe ;
 * - direction : lecture transversale, journal d'audit complet, suppression de clients ;
 * - administrateur : technique uniquement, aucune donnée client.
 */
export const MATRICE: Readonly<Record<RoleCode, readonly Permission[]>> = {
  courtier: ["client.lire", "client.ecrire", "utilisateur.lire", "audit.lire"],
  fiduciaire: ["client.lire", "client.ecrire", "utilisateur.lire", "audit.lire"],
  informaticien: ["client.lire", "client.ecrire", "utilisateur.lire", "audit.lire"],
  back_office: ["client.lire", "client.ecrire", "utilisateur.lire", "audit.lire"],
  direction: [
    "client.lire",
    "client.ecrire",
    "client.supprimer",
    "utilisateur.lire",
    "audit.lire",
    "audit.lire_tout",
  ],
  administrateur: [
    "utilisateur.lire",
    "utilisateur.gerer",
    "role.gerer",
    "audit.lire",
    "audit.lire_tout",
  ],
};
