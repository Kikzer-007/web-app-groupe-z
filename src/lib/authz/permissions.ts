import type { EntiteCode, Perimetre } from "@/generated/prisma/enums";
import { CATALOGUE_PERMISSIONS } from "./catalogue";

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
  | "client.exporter"
  | "contact.gerer"
  | "utilisateur.lire"
  | "utilisateur.gerer"
  | "role.gerer"
  | "referentiel.gerer"
  | "collaborateur.consulter"
  | "collaborateur.modifier"
  | "collaborateur.rh.consulter"
  | "collaborateur.rh.modifier"
  | "collaborateur.exporter"
  | "cout_horaire.consulter"
  | "cout_horaire.modifier"
  | "competence.consulter"
  | "competence.modifier"
  | "mandat.consulter"
  | "mandat.creer"
  | "mandat.modifier"
  | "mandat.attribuer"
  | "mandat.cloturer"
  | "audit.lire"
  | "audit.lire_tout"
  | "audit.exporter"
  | "activite.gerer"
  | "tache.gerer"
  | "tache.exporter"
  | "processus.gerer"
  | "processus.lancer"
  | "temps.saisir"
  | "temps.consulter"
  | "temps.valider"
  | "temps.verrouiller"
  | "temps.exporter"
  | "budget.gerer"
  | "rentabilite.consulter"
  | "finances.exporter"
  | "honoraire.saisir"
  | "finances.parametrer"
  | "cockpit.consulter"
  | "cockpit.parametrer"
  | "capacite.consulter"
  | "capacite.exporter"
  | "jour_ferie.gerer"
  | "qualite.consulter"
  | "qualite.parametrer"
  | "qualite.exporter"
  | "demande.saisir"
  | "demande.consulter_tout"
  | "demande.parametrer"
  | "prospect.gerer"
  | "offre.gerer"
  | "crm.consulter"
  | "crm.parametrer"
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
  | "opportunite.exporter"
  | "echeance.gerer"
  | "echeance.exporter"
  | "piece.demander"
  | "validation.traiter"
  | "sync.lire"
  | "dossier.gerer"
  | "rubrique.gerer"
  | "acces.gerer"
  | "acces.interne";

/**
 * Toutes les permissions hors entités, dans l'ordre du catalogue
 * (`catalogue.ts`, rangées par module), pour l'administration et la validation.
 */
export const PERMISSIONS = Object.keys(CATALOGUE_PERMISSIONS) as readonly Exclude<
  Permission,
  PermissionEntite
>[];

/** Vrai si `valeur` est une permission connue hors entités (validation des saisies et de la base). */
export function estPermission(valeur: string): valeur is Exclude<Permission, PermissionEntite> {
  return Object.hasOwn(CATALOGUE_PERMISSIONS, valeur);
}

/**
 * Permissions qu'un administrateur peut accorder individuellement à un
 * collaborateur, en plus de son rôle (Q14, « comme Odoo »). Les permissions
 * nLPD restent réservées au rôle administrateur (Q18) et ne s'accordent pas
 * à l'unité ; l'accès aux entités découle toujours du rôle.
 */
export const PERMISSIONS_INDIVIDUELLES: readonly Exclude<Permission, PermissionEntite>[] =
  PERMISSIONS.filter((p) => CATALOGUE_PERMISSIONS[p].attribuableIndividuellement);

/** Libellés français des permissions, pour l'administration et le journal. */
export const LIBELLES_PERMISSIONS: Readonly<Record<Exclude<Permission, PermissionEntite>, string>> =
  Object.fromEntries(PERMISSIONS.map((p) => [p, CATALOGUE_PERMISSIONS[p].libelle])) as Record<
    Exclude<Permission, PermissionEntite>,
    string
  >;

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

/** Les six rôles de départ (rôles `systeme` en base). */
export const CODES_ROLES_DEPART = [
  "courtier",
  "fiduciaire",
  "informaticien",
  "back_office",
  "direction",
  "administrateur",
] as const;
export type CodeRoleDepart = (typeof CODES_ROLES_DEPART)[number];

/**
 * Permissions des **rôles de départ** (hors accès aux entités, qui découle de
 * `role_entite`). Depuis l'étape 0.2 du lot 0 (docs/plans/fms-lot-0.md), les
 * rôles et leurs permissions vivent en base (`role_permission`) et
 * s'administrent sans déploiement : cette table ne sert plus qu'au seed, à la
 * migration de reprise et aux tests. Elle décrit les rôles tels que validés :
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
  // FMS lot 0, étape 0.7 : annuaire et compétences, pour tous.
  "collaborateur.consulter",
  "competence.consulter",
  // FMS lot 1, étape 1.7 : contacts des clients (toutes entités).
  "contact.gerer",
  // FMS lot 2, étape 2.0 : exports de ses propres listes de travail.
  "tache.exporter",
  "echeance.exporter",
  "opportunite.exporter",
  // FMS lot 5, étape 5.2 : demandes clients, pour tout le groupe (L5-4).
  "demande.saisir",
  // Étape 5.3 : prospects, pour les rôles qui ont déjà le pipeline.
  "prospect.gerer",
  // Étape 5.4 : offres, les mêmes.
  "offre.gerer",
];

export const ROLES_DE_DEPART: Readonly<Record<CodeRoleDepart, readonly Permission[]>> = {
  courtier: [...METIER, "sensibilite.sante.lire"],
  fiduciaire: [
    ...METIER,
    "sensibilite.salaire.lire",
    "sensibilite.fiscal.lire",
    "validation.traiter",
    "dossier.gerer",
    // FMS lot 1 : mandats fiduciaires (L1-4 : l'équipe du mandat le modifie).
    "mandat.consulter",
    "mandat.creer",
    "mandat.modifier",
    // FMS lot 2, étape 2.3 : lancer un processus sur un mandat dont on est membre.
    "processus.lancer",
    // Étape 2.5 : saisie du temps, fiduciaire d'abord (L2-2).
    "temps.saisir",
  ],
  informaticien: [...METIER],
  back_office: [
    ...METIER,
    "document.supprimer",
    "regle.lire",
    "dossier.gerer",
    "mandat.consulter",
    // Étape 2.0 : export de la liste des clients.
    "client.exporter",
    // FMS lot 3, étape 3.1 : saisie des honoraires facturés (L3-2).
    "honoraire.saisir",
  ],
  direction: [
    ...METIER,
    "document.supprimer",
    "client.supprimer",
    "audit.lire_tout",
    "regle.lire",
    "regle.gerer",
    "rubrique.gerer",
    "acces.gerer",
    "referentiel.gerer",
    // Étape 0.7 : la direction tient les fiches collaborateurs (L0-4).
    "collaborateur.modifier",
    "collaborateur.rh.consulter",
    "collaborateur.rh.modifier",
    "cout_horaire.consulter",
    "cout_horaire.modifier",
    "competence.modifier",
    // FMS lot 1 : tous les mandats (périmètre « tout »), équipe et clôture.
    "mandat.consulter",
    "mandat.creer",
    "mandat.modifier",
    "mandat.attribuer",
    "mandat.cloturer",
    // FMS lot 2, étape 2.0 : exports des clients, de l'annuaire et du journal.
    "client.exporter",
    "collaborateur.exporter",
    "audit.exporter",
    // FMS lot 2, étape 2.3 : modèles de processus et lancement.
    "processus.gerer",
    "processus.lancer",
    // Étape 2.5 : saisie du temps, heures de toute l'équipe (L2-8).
    "temps.saisir",
    "temps.consulter",
    // Étape 2.6 : validation, verrouillage du mois, export des temps.
    "temps.valider",
    "temps.verrouiller",
    "temps.exporter",
    // FMS lot 3, étape 3.0 : budgets de tous les mandats ; coût et marge (L3-3).
    "budget.gerer",
    "rentabilite.consulter",
    "finances.exporter",
    // Étape 3.1 : honoraires facturés (L3-2).
    "honoraire.saisir",
    // Étape 3.4 : seuils de dépassement des budgets (L3-5).
    "finances.parametrer",
    // FMS lot 4, étape 4.0 : cockpit, capacité, jours fériés.
    "cockpit.consulter",
    "cockpit.parametrer",
    "capacite.consulter",
    "capacite.exporter",
    "jour_ferie.gerer",
    // FMS lot 5, étape 5.0 : qualité, contrôle à quatre yeux.
    "qualite.consulter",
    "qualite.parametrer",
    "qualite.exporter",
    // Étape 5.2 : toutes les demandes, catégories.
    "demande.consulter_tout",
    "demande.parametrer",
    // Étape 5.4 : étapes du pipeline, origines, motifs de perte.
    "crm.consulter",
    "crm.parametrer",
  ],
  administrateur: [
    "utilisateur.lire",
    "utilisateur.gerer",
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
    "referentiel.gerer",
    "collaborateur.consulter",
    "competence.consulter",
    "audit.exporter",
    // FMS lot 4, étape 4.0 : jours fériés.
    "jour_ferie.gerer",
  ],
};

/** Permissions d'un rôle de départ, triées (seed et tests). */
export function permissionsDeDepart(role: CodeRoleDepart): Permission[] {
  return [...new Set(ROLES_DE_DEPART[role])].sort();
}

/**
 * Périmètres des rôles de départ (étape 0.3) : « entite » partout, sauf
 * l'annuaire des collaborateurs, que la direction et l'administrateur voient
 * en entier (comme avant, quand la base lisait leur nom de rôle).
 */
export const PERIMETRES_DE_DEPART: Readonly<
  Record<CodeRoleDepart, readonly { module: string; perimetre: Perimetre }[]>
> = {
  courtier: [],
  fiduciaire: [],
  informaticien: [],
  back_office: [],
  direction: [
    { module: "administration", perimetre: "tout" },
    { module: "collaborateurs", perimetre: "tout" },
    { module: "mandats", perimetre: "tout" },
  ],
  administrateur: [
    { module: "administration", perimetre: "tout" },
    { module: "collaborateurs", perimetre: "tout" },
  ],
};
