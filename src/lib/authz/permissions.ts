import type { EntiteCode, RoleCode } from "@/generated/prisma/enums";

/**
 * Permissions de la web-app. Union fermée : une permission inconnue est une
 * erreur de compilation. Les permissions `sensibilite.*` protègent les
 * documents (et plus tard les champs) santé, salaire et fiscal, en plus de
 * l'accès à l'entité. `nlpd.*` est réservé à l'administrateur (Q18).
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
  | "activite.gerer"
  | "tache.gerer"
  | "document.lire"
  | "document.ecrire"
  | "document.supprimer"
  | "consentement.gerer"
  | "sensibilite.sante.lire"
  | "sensibilite.salaire.lire"
  | "sensibilite.fiscal.lire"
  | "nlpd.exporter"
  | "nlpd.effacer";

/** Toutes les permissions hors entités, pour les écrans d'administration et la validation. */
export const PERMISSIONS: readonly Exclude<Permission, PermissionEntite>[] = [
  "client.lire",
  "client.ecrire",
  "client.supprimer",
  "utilisateur.lire",
  "utilisateur.gerer",
  "role.gerer",
  "audit.lire",
  "audit.lire_tout",
  "activite.gerer",
  "tache.gerer",
  "document.lire",
  "document.ecrire",
  "document.supprimer",
  "consentement.gerer",
  "sensibilite.sante.lire",
  "sensibilite.salaire.lire",
  "sensibilite.fiscal.lire",
  "nlpd.exporter",
  "nlpd.effacer",
];

/** Sensibilité d'un document → permission requise (normale : aucune). */
export const PERMISSION_PAR_SENSIBILITE = {
  normale: null,
  sante: "sensibilite.sante.lire",
  salaire: "sensibilite.salaire.lire",
  fiscal: "sensibilite.fiscal.lire",
} as const satisfies Record<string, Permission | null>;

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
 * Validée avec le client (docs/questions.md Q2, Q14, Q18) :
 * - rôles opérationnels : fiche client du groupe, activités, tâches, documents, consentements ;
 *   santé pour les courtiers, salaire et fiscal pour la fiduciaire ;
 * - back-office : les trois entités, écriture des données groupe, suppression de documents ;
 * - direction : lecture transversale, journal d'audit complet, suppression de clients,
 *   pas de données sensibles sans permission individuelle ;
 * - administrateur : technique, plus l'export et l'effacement nLPD (« super-admin »).
 */
const METIER: readonly Permission[] = [
  "client.lire",
  "client.ecrire",
  "utilisateur.lire",
  "audit.lire",
  "activite.gerer",
  "tache.gerer",
  "document.lire",
  "document.ecrire",
  "consentement.gerer",
];

export const MATRICE: Readonly<Record<RoleCode, readonly Permission[]>> = {
  courtier: [...METIER, "sensibilite.sante.lire"],
  fiduciaire: [...METIER, "sensibilite.salaire.lire", "sensibilite.fiscal.lire"],
  informaticien: [...METIER],
  back_office: [...METIER, "document.supprimer"],
  direction: [...METIER, "document.supprimer", "client.supprimer", "audit.lire_tout"],
  administrateur: [
    "utilisateur.lire",
    "utilisateur.gerer",
    "role.gerer",
    "audit.lire",
    "audit.lire_tout",
    "nlpd.exporter",
    "nlpd.effacer",
  ],
};
