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
  | "nlpd.effacer"
  | "evenement.saisir"
  | "regle.lire"
  | "regle.gerer"
  | "opportunite.gerer"
  | "echeance.gerer"
  | "piece.demander"
  | "validation.traiter"
  | "sync.lire"
  | "dossier.gerer"
  | "rubrique.gerer"
  | "acces.gerer"
  | "acces.interne";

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
  "evenement.saisir",
  "regle.lire",
  "regle.gerer",
  "opportunite.gerer",
  "echeance.gerer",
  "piece.demander",
  "validation.traiter",
  "sync.lire",
  "dossier.gerer",
  "rubrique.gerer",
  "acces.gerer",
  "acces.interne",
];

/** Vrai si `valeur` est une permission connue hors entités (validation des saisies et de la base). */
export function estPermission(valeur: string): valeur is Exclude<Permission, PermissionEntite> {
  return (PERMISSIONS as readonly string[]).includes(valeur);
}

/**
 * Permissions qu'un administrateur peut accorder individuellement à un
 * collaborateur, en plus de son rôle (Q14, « comme Odoo »). Les permissions
 * nLPD restent réservées au rôle administrateur (Q18) et ne s'accordent pas
 * à l'unité ; l'accès aux entités découle toujours du rôle.
 */
export const PERMISSIONS_INDIVIDUELLES: readonly Exclude<Permission, PermissionEntite>[] =
  PERMISSIONS.filter((p) => !p.startsWith("nlpd."));

/** Libellés français des permissions, pour l'administration et le journal. */
export const LIBELLES_PERMISSIONS: Readonly<Record<Exclude<Permission, PermissionEntite>, string>> =
  {
    "client.lire": "Consulter les fiches clients",
    "client.ecrire": "Créer et modifier les fiches clients",
    "client.supprimer": "Supprimer des fiches clients",
    "utilisateur.lire": "Consulter les collaborateurs",
    "utilisateur.gerer": "Gérer les collaborateurs (rôles, activation, permissions)",
    "role.gerer": "Gérer les rôles",
    "audit.lire": "Consulter son propre journal d'audit",
    "audit.lire_tout": "Consulter tout le journal d'audit",
    "activite.gerer": "Gérer les activités",
    "tache.gerer": "Gérer les tâches",
    "document.lire": "Consulter les documents",
    "document.ecrire": "Déposer des documents",
    "document.supprimer": "Supprimer des documents",
    "consentement.gerer": "Gérer les consentements",
    "sensibilite.sante.lire": "Données sensibles : santé",
    "sensibilite.salaire.lire": "Données sensibles : salaires",
    "sensibilite.fiscal.lire": "Données sensibles : fiscal",
    "nlpd.exporter": "nLPD : exporter les données d'un client",
    "nlpd.effacer": "nLPD : effacer un client",
    "evenement.saisir": "Signaler un événement métier sur une fiche",
    "regle.lire": "Consulter les règles d'automatisation et leurs déclenchements",
    "regle.gerer": "Activer les règles d'automatisation et régler leurs seuils",
    "opportunite.gerer": "Gérer les opportunités (pipeline) et recommander",
    "echeance.gerer": "Gérer les échéances et leurs relances",
    "piece.demander": "Demander des pièces au client et les valider",
    "validation.traiter": "Traiter la file de validation (écritures Abacus)",
    "sync.lire": "Consulter les ordres externes et les synchronisations",
    "dossier.gerer": "Tenir le dossier permanent (numéros, affiliations sociales, pièces)",
    "rubrique.gerer": "Tenir la liste des pièces du dossier permanent",
    "acces.gerer": "Gérer les accès en ligne de tous les clients de ses entités",
    "acces.interne": "Consulter et gérer les accès en ligne du groupe",
  };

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
 *
 * Phase 3 (docs/plans/phase-3.md §10) : les rôles métier signalent des
 * événements, gèrent les opportunités, les échéances et les demandes de
 * pièces ; le back-office lit les règles ; la direction et l'administrateur
 * les règlent. La fiduciaire traite la file de validation (étape 6) ;
 * l'administrateur consulte les ordres externes.
 *
 * Dossier permanent (évolution du 14.12.2026) : la fiduciaire et le
 * back-office le tiennent ; la direction et l'administrateur tiennent la
 * liste des pièces (rubriques).
 *
 * Accès en ligne (évolution du 14.12.2026) : le responsable du mandat
 * (conseiller principal, vérifié en base) gère les accès de ses clients ;
 * `acces.gerer` (direction, administrateur) ceux de tous les clients de ses
 * entités. Les accès du groupe (`acces.interne`) sont réservés à
 * l'administrateur et aux personnes à qui il les accorde.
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
  "evenement.saisir",
  "opportunite.gerer",
  "echeance.gerer",
  "piece.demander",
];

export const MATRICE: Readonly<Record<RoleCode, readonly Permission[]>> = {
  courtier: [...METIER, "sensibilite.sante.lire"],
  fiduciaire: [
    ...METIER,
    "sensibilite.salaire.lire",
    "sensibilite.fiscal.lire",
    "validation.traiter",
    "dossier.gerer",
  ],
  informaticien: [...METIER],
  back_office: [...METIER, "document.supprimer", "regle.lire", "dossier.gerer"],
  direction: [
    ...METIER,
    "document.supprimer",
    "client.supprimer",
    "audit.lire_tout",
    "regle.lire",
    "regle.gerer",
    "rubrique.gerer",
    "acces.gerer",
  ],
  administrateur: [
    "utilisateur.lire",
    "utilisateur.gerer",
    "role.gerer",
    "audit.lire",
    "audit.lire_tout",
    "nlpd.exporter",
    "nlpd.effacer",
    "regle.lire",
    "regle.gerer",
    "sync.lire",
    "rubrique.gerer",
    "acces.gerer",
    "acces.interne",
  ],
};
