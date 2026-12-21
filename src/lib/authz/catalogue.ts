import type { Permission, PermissionEntite } from "./permissions";

/**
 * Catalogue des modules et des permissions (FMS, lot 0, étape 0.1 :
 * docs/plans/fms-lot-0.md). Le code déclare ce qui existe : une permission
 * n'a de sens que si un écran ou une règle RLS la vérifie. La base en garde
 * un miroir (tables `module` et `permission`), tenu à jour par migration ;
 * le test d'intégration `catalogue-acces` échoue si les deux divergent
 * (`npm run acces:catalogue-sql` produit le SQL à placer dans la migration).
 *
 * Les rôles et les attributions passeront en base à l'étape 0.2.
 */

export const ACTIONS_PERMISSION = [
  "consulter",
  "creer",
  "modifier",
  "supprimer",
  "exporter",
  "valider",
  "attribuer",
  "administrer",
] as const;
export type ActionPermission = (typeof ACTIONS_PERMISSION)[number];

export const LIBELLES_ACTION: Readonly<Record<ActionPermission, string>> = {
  consulter: "Consulter",
  creer: "Créer",
  modifier: "Modifier",
  supprimer: "Supprimer",
  exporter: "Exporter",
  valider: "Valider",
  attribuer: "Attribuer",
  administrer: "Administrer",
};

export type DefinitionModule = {
  libelle: string;
  description: string;
  ordre: number;
  /** Non désactivable (l'administration doit toujours rester accessible). */
  systeme: boolean;
};

/**
 * Modules, d'après les écrans existants (evolutions/gestion-utilisateurs.md,
 * GU-2) complétés du dossier permanent et des accès en ligne (14.12.2026).
 */
export const MODULES = {
  cockpit: {
    libelle: "Cockpit",
    description: "Indicateurs, capacité et taux d'occupation, aide à l'affectation",
    ordre: 5,
    systeme: false,
  },
  clients: {
    libelle: "Clients",
    description: "Liste des clients, fiche groupe, ouverture d'un client",
    ordre: 10,
    systeme: false,
  },
  mandats: {
    libelle: "Mandats",
    description: "Mandats fiduciaires : prestations, équipe, cycle de vie, portefeuille",
    ordre: 15,
    systeme: false,
  },
  temps: {
    libelle: "Temps",
    description: "Saisie des heures, validation et verrouillage du mois",
    ordre: 25,
    systeme: false,
  },
  qualite: {
    libelle: "Qualité",
    description: "Listes de contrôle, contrôles à quatre yeux, anomalies",
    ordre: 22,
    systeme: false,
  },
  demandes: {
    libelle: "Demandes clients",
    description: "Demandes des clients, échéances de réponse, tâches liées",
    ordre: 23,
    systeme: false,
  },
  prospects: {
    libelle: "Prospects et offres",
    description: "Prospects séparés des clients, conversion à la signature",
    ordre: 24,
    systeme: false,
  },
  finances: {
    libelle: "Finances internes",
    description: "Budgets, honoraires et rentabilité des mandats",
    ordre: 27,
    systeme: false,
  },
  historique_taches: {
    libelle: "Historique et tâches",
    description: "Historique des activités de la fiche, tâches, « Mes tâches »",
    ordre: 20,
    systeme: false,
  },
  documents: {
    libelle: "Documents",
    description: "Dépôt, consultation et suppression des documents",
    ordre: 30,
    systeme: false,
  },
  donnees_sensibles: {
    libelle: "Données sensibles",
    description: "Documents et données santé, salaire et fiscal",
    ordre: 40,
    systeme: false,
  },
  consentements: {
    libelle: "Consentements",
    description: "Consentements au traitement et au partage des données",
    ordre: 50,
    systeme: false,
  },
  evenements: {
    libelle: "Événements",
    description: "Événements métier signalés sur les fiches",
    ordre: 60,
    systeme: false,
  },
  pipeline: {
    libelle: "Pipeline",
    description: "Opportunités et recommandations entre entités",
    ordre: 70,
    systeme: false,
  },
  echeances_pieces: {
    libelle: "Échéances et pièces",
    description: "Échéances, relances et demandes de pièces au client",
    ordre: 80,
    systeme: false,
  },
  validation: {
    libelle: "Validation",
    description: "File de validation des écritures externes et ordres envoyés",
    ordre: 90,
    systeme: false,
  },
  dossier_permanent: {
    libelle: "Dossier permanent",
    description: "Numéros d'entreprise, assurances sociales et pièces permanentes",
    ordre: 100,
    systeme: false,
  },
  acces_en_ligne: {
    libelle: "Accès en ligne",
    description: "Identifiants et liens Bitwarden des clients et du groupe",
    ordre: 110,
    systeme: false,
  },
  regles: {
    libelle: "Règles d'automatisation",
    description: "Règles internes, seuils et déclenchements",
    ordre: 120,
    systeme: false,
  },
  journal: {
    libelle: "Journal d'audit",
    description: "Traçabilité des lectures et des modifications",
    ordre: 130,
    systeme: false,
  },
  administration: {
    libelle: "Administration des accès",
    description: "Collaborateurs, rôles, permissions et modules",
    ordre: 140,
    systeme: true,
  },
  nlpd: {
    libelle: "nLPD",
    description: "Export et effacement des données d'un client, durées de conservation",
    ordre: 150,
    systeme: false,
  },
  collaborateurs: {
    libelle: "Collaborateurs",
    description: "Annuaire, fiche collaborateur, compétences, absences, données RH et coût horaire",
    ordre: 160,
    systeme: false,
  },
} as const satisfies Record<string, DefinitionModule>;
export type CodeModule = keyof typeof MODULES;
export const CODES_MODULES = Object.keys(MODULES) as CodeModule[];

export type DefinitionPermission = {
  module: CodeModule;
  action: ActionPermission;
  libelle: string;
  /** Donne accès à des données sensibles : affichée à part, lecture prudente. */
  sensible: boolean;
  /** Peut s'accorder à l'unité en plus d'un rôle (les permissions nLPD non : Q18). */
  attribuableIndividuellement: boolean;
  /** Réservée au super-administrateur (D5 : créer et modifier les rôles). */
  reserveeSuperAdmin: boolean;
};

type PermissionFonctionnelle = Exclude<Permission, PermissionEntite>;

const p = (
  module: CodeModule,
  action: ActionPermission,
  libelle: string,
  options: Partial<
    Pick<DefinitionPermission, "sensible" | "attribuableIndividuellement" | "reserveeSuperAdmin">
  > = {},
): DefinitionPermission => ({
  module,
  action,
  libelle,
  sensible: options.sensible ?? false,
  attribuableIndividuellement: options.attribuableIndividuellement ?? true,
  reserveeSuperAdmin: options.reserveeSuperAdmin ?? false,
});

/**
 * Toutes les permissions fonctionnelles. Les codes existants sont gardés tels
 * quels : les politiques RLS les lisent. Exhaustif par construction (un code
 * manquant ou inconnu est une erreur de compilation).
 */
export const CATALOGUE_PERMISSIONS: Readonly<
  Record<PermissionFonctionnelle, DefinitionPermission>
> = {
  "client.lire": p("clients", "consulter", "Consulter les fiches clients"),
  "client.ecrire": p("clients", "modifier", "Créer et modifier les fiches clients"),
  "contact.gerer": p("clients", "modifier", "Ajouter, lier et modifier les contacts des clients"),
  "client.supprimer": p("clients", "supprimer", "Supprimer des fiches clients"),
  "client.exporter": p("clients", "exporter", "Exporter la liste des clients (CSV, Excel)"),
  "activite.gerer": p("historique_taches", "modifier", "Gérer les activités"),
  "tache.gerer": p("historique_taches", "modifier", "Gérer les tâches"),
  "tache.exporter": p("historique_taches", "exporter", "Exporter les tâches (CSV, Excel)"),
  "processus.gerer": p(
    "historique_taches",
    "administrer",
    "Gérer les modèles de processus (étapes, rôles, délais)",
  ),
  "temps.saisir": p("temps", "creer", "Saisir ses heures (Ma semaine, depuis une tâche)"),
  "temps.consulter": p(
    "temps",
    "consulter",
    "Consulter les heures de toute l'équipe (entités du périmètre)",
  ),
  "temps.valider": p(
    "temps",
    "valider",
    "Valider ou refuser les heures de toute l'équipe (entités du périmètre)",
  ),
  "temps.verrouiller": p("temps", "administrer", "Verrouiller et déverrouiller un mois de temps"),
  "temps.exporter": p("temps", "exporter", "Exporter les temps saisis (CSV, Excel)"),
  // FMS lot 3 (docs/plans/fms-lot-3.md § 4). Le responsable d'un mandat en
  // tient le budget sans permission (vérifié en base) ; coût et marge restent
  // à la direction (L3-3).
  "budget.gerer": p(
    "finances",
    "modifier",
    "Tenir les budgets de tous les mandats (entités du périmètre)",
  ),
  "rentabilite.consulter": p(
    "finances",
    "consulter",
    "Voir budgets, coût interne et marge de tous les mandats",
    { sensible: true },
  ),
  "finances.parametrer": p("finances", "modifier", "Régler les seuils de dépassement des budgets"),
  "cockpit.consulter": p("cockpit", "consulter", "Voir le cockpit des entités du périmètre", {
    sensible: true,
  }),
  "cockpit.parametrer": p(
    "cockpit",
    "modifier",
    "Régler les seuils de charge et la cible du taux productif",
  ),
  "capacite.consulter": p(
    "cockpit",
    "consulter",
    "Voir la capacité et l'occupation des collaborateurs du périmètre",
    { sensible: true },
  ),
  "capacite.exporter": p("cockpit", "exporter", "Exporter la capacité (CSV, Excel)", {
    sensible: true,
  }),
  "jour_ferie.gerer": p("cockpit", "modifier", "Tenir les jours fériés"),
  "qualite.consulter": p(
    "qualite",
    "consulter",
    "Voir et faire les contrôles de toutes les tâches du périmètre",
  ),
  "qualite.parametrer": p(
    "qualite",
    "modifier",
    "Tenir les listes de contrôle et marquer une tâche « contrôle requis »",
  ),
  "qualite.exporter": p("qualite", "exporter", "Exporter les contrôles (CSV, Excel)"),
  "demande.saisir": p("demandes", "creer", "Saisir et suivre les demandes de ses clients"),
  "prospect.gerer": p("prospects", "creer", "Suivre les prospects de ses entités"),
  "offre.gerer": p("prospects", "creer", "Établir et suivre les offres de ses entités"),
  "demande.consulter_tout": p("demandes", "consulter", "Voir toutes les demandes de ses entités"),
  "demande.parametrer": p(
    "demandes",
    "modifier",
    "Tenir les catégories de demandes et leurs délais",
  ),
  "honoraire.saisir": p(
    "finances",
    "creer",
    "Saisir, corriger et annuler les honoraires facturés (mandats du périmètre)",
    { sensible: true },
  ),
  "finances.exporter": p(
    "finances",
    "exporter",
    "Exporter les budgets, honoraires et la rentabilité (CSV, Excel)",
    { sensible: true },
  ),
  "processus.lancer": p(
    "historique_taches",
    "creer",
    "Lancer un processus sur un mandat (membres du mandat)",
  ),
  "document.lire": p("documents", "consulter", "Consulter les documents"),
  "document.ecrire": p("documents", "creer", "Déposer des documents"),
  "document.supprimer": p("documents", "supprimer", "Supprimer des documents"),
  "sensibilite.sante.lire": p("donnees_sensibles", "consulter", "Données sensibles : santé", {
    sensible: true,
  }),
  "sensibilite.salaire.lire": p("donnees_sensibles", "consulter", "Données sensibles : salaires", {
    sensible: true,
  }),
  "sensibilite.fiscal.lire": p("donnees_sensibles", "consulter", "Données sensibles : fiscal", {
    sensible: true,
  }),
  "consentement.gerer": p("consentements", "modifier", "Gérer les consentements"),
  "evenement.saisir": p("evenements", "creer", "Signaler un événement métier sur une fiche"),
  "opportunite.gerer": p(
    "pipeline",
    "modifier",
    "Gérer les opportunités (pipeline) et recommander",
  ),
  "opportunite.exporter": p("pipeline", "exporter", "Exporter le pipeline (CSV, Excel)"),
  "crm.consulter": p(
    "pipeline",
    "consulter",
    "Voir les indicateurs commerciaux des entités du périmètre",
    { sensible: true },
  ),
  "crm.parametrer": p(
    "pipeline",
    "modifier",
    "Tenir les étapes du pipeline, les origines et les motifs de perte",
  ),
  "echeance.gerer": p("echeances_pieces", "modifier", "Gérer les échéances et leurs relances"),
  "echeance.exporter": p("echeances_pieces", "exporter", "Exporter les échéances (CSV, Excel)"),
  "piece.demander": p("echeances_pieces", "creer", "Demander des pièces au client et les valider"),
  "validation.traiter": p(
    "validation",
    "valider",
    "Traiter la file de validation (écritures Abacus)",
  ),
  "sync.lire": p(
    "validation",
    "consulter",
    "Consulter les ordres externes et les synchronisations",
  ),
  "dossier.gerer": p(
    "dossier_permanent",
    "modifier",
    "Tenir le dossier permanent (numéros, affiliations sociales, pièces)",
  ),
  "rubrique.gerer": p(
    "dossier_permanent",
    "administrer",
    "Tenir la liste des pièces du dossier permanent",
  ),
  "acces.gerer": p(
    "acces_en_ligne",
    "modifier",
    "Gérer les accès en ligne de tous les clients de ses entités",
  ),
  "acces.interne": p(
    "acces_en_ligne",
    "administrer",
    "Consulter et gérer les accès en ligne du groupe",
    { sensible: true },
  ),
  "regle.lire": p(
    "regles",
    "consulter",
    "Consulter les règles d'automatisation et leurs déclenchements",
  ),
  "regle.gerer": p(
    "regles",
    "administrer",
    "Activer les règles d'automatisation et régler leurs seuils",
  ),
  "audit.lire": p("journal", "consulter", "Consulter son propre journal d'audit"),
  "audit.lire_tout": p("journal", "administrer", "Consulter tout le journal d'audit"),
  "audit.exporter": p("journal", "exporter", "Exporter le journal d'audit (CSV, Excel)"),
  "utilisateur.lire": p("administration", "consulter", "Consulter les collaborateurs"),
  "utilisateur.gerer": p(
    "administration",
    "attribuer",
    "Gérer les collaborateurs (rôles, activation, permissions)",
  ),
  "role.gerer": p("administration", "administrer", "Gérer les rôles", {
    reserveeSuperAdmin: true,
  }),
  "collaborateur.consulter": p(
    "collaborateurs",
    "consulter",
    "Consulter l'annuaire et les fiches collaborateurs",
  ),
  "collaborateur.modifier": p(
    "collaborateurs",
    "modifier",
    "Modifier les fiches collaborateurs (fonction, équipe, supérieur, statut)",
  ),
  "collaborateur.rh.consulter": p(
    "collaborateurs",
    "consulter",
    "Consulter les données RH (contrat, taux d'activité, motif des absences)",
    { sensible: true },
  ),
  "collaborateur.rh.modifier": p(
    "collaborateurs",
    "modifier",
    "Modifier les données RH (contrat, absences)",
    { sensible: true },
  ),
  "collaborateur.exporter": p(
    "collaborateurs",
    "exporter",
    "Exporter l'annuaire et la matrice des compétences (CSV, Excel)",
  ),
  "cout_horaire.consulter": p("collaborateurs", "consulter", "Consulter les coûts horaires", {
    sensible: true,
  }),
  "cout_horaire.modifier": p("collaborateurs", "modifier", "Modifier les coûts horaires", {
    sensible: true,
  }),
  "competence.consulter": p("collaborateurs", "consulter", "Consulter les compétences"),
  "competence.modifier": p("collaborateurs", "modifier", "Évaluer les compétences"),
  // FMS lot 1 (docs/plans/fms-lot-1.md § 3). Modifier, changer l'équipe et
  // clôturer se limitent en base aux membres et au responsable du mandat
  // (L1-4), sauf périmètre « tout » (direction).
  "mandat.consulter": p("mandats", "consulter", "Consulter les mandats et le portefeuille"),
  "mandat.creer": p("mandats", "creer", "Créer un mandat"),
  "mandat.modifier": p(
    "mandats",
    "modifier",
    "Modifier un mandat (prestations, volet, statut) dont on est membre",
  ),
  "mandat.attribuer": p("mandats", "attribuer", "Changer l'équipe de tout mandat du périmètre"),
  "mandat.cloturer": p("mandats", "valider", "Clôturer tout mandat du périmètre"),
  "referentiel.gerer": p(
    "administration",
    "administrer",
    "Tenir les référentiels (équipes, prestations, niveaux de compétence)",
  ),
  "nlpd.exporter": p("nlpd", "exporter", "nLPD : exporter les données d'un client", {
    sensible: true,
    attribuableIndividuellement: false,
  }),
  "nlpd.effacer": p("nlpd", "supprimer", "nLPD : effacer un client", {
    sensible: true,
    attribuableIndividuellement: false,
  }),
};

/** Permissions d'un module, dans l'ordre du catalogue. */
export function permissionsDuModule(module: CodeModule): PermissionFonctionnelle[] {
  return (Object.keys(CATALOGUE_PERMISSIONS) as PermissionFonctionnelle[]).filter(
    (code) => CATALOGUE_PERMISSIONS[code].module === module,
  );
}

// ---------------------------------------------------------------------------
// Miroir en base : comparaison et SQL de mise à jour.
// ---------------------------------------------------------------------------

export type LigneModule = { code: string } & DefinitionModule;
export type LignePermission = { code: string } & DefinitionPermission;

export type EcartCatalogue = {
  modulesManquants: string[];
  modulesDifferents: string[];
  modulesObsoletes: string[];
  permissionsManquantes: string[];
  permissionsDifferentes: string[];
  permissionsObsoletes: string[];
};

function lignesModules(): LigneModule[] {
  return CODES_MODULES.map((code) => ({ code, ...MODULES[code] }));
}

function lignesPermissions(): LignePermission[] {
  return (Object.keys(CATALOGUE_PERMISSIONS) as PermissionFonctionnelle[]).map((code) => ({
    code,
    ...CATALOGUE_PERMISSIONS[code],
  }));
}

function memes<T extends { code: string }>(a: T, b: T): boolean {
  return (Object.keys(a) as (keyof T)[]).every((k) => a[k] === b[k]);
}

function comparer<T extends { code: string }>(code: readonly T[], base: readonly T[]) {
  const parCode = new Map(base.map((l) => [l.code, l]));
  const attendus = new Set(code.map((l) => l.code));
  return {
    manquants: code.filter((l) => !parCode.has(l.code)).map((l) => l.code),
    differents: code
      .filter((l) => parCode.has(l.code) && !memes(l, parCode.get(l.code)!))
      .map((l) => l.code),
    obsoletes: base.filter((l) => !attendus.has(l.code)).map((l) => l.code),
  };
}

/**
 * Écart entre le catalogue du code et son miroir en base (le champ `actif`
 * des modules, réglé par le super-administrateur, n'est pas comparé).
 */
export function ecartCatalogue(base: {
  modules: readonly LigneModule[];
  permissions: readonly LignePermission[];
}): EcartCatalogue {
  const m = comparer(lignesModules(), base.modules);
  const p = comparer(lignesPermissions(), base.permissions);
  return {
    modulesManquants: m.manquants,
    modulesDifferents: m.differents,
    modulesObsoletes: m.obsoletes,
    permissionsManquantes: p.manquants,
    permissionsDifferentes: p.differents,
    permissionsObsoletes: p.obsoletes,
  };
}

export function catalogueAJour(ecart: EcartCatalogue): boolean {
  return Object.values(ecart).every((liste) => liste.length === 0);
}

const sql = (v: string | number | boolean) =>
  typeof v === "string" ? `'${v.replaceAll("'", "''")}'` : String(v);

/**
 * SQL idempotent qui aligne la base sur le catalogue du code : ajoute et
 * met à jour, ne supprime jamais (une permission retirée du code se retire
 * par une migration écrite à la main, après revue des attributions).
 */
export function sqlCatalogue(): string {
  const modules = lignesModules()
    .map((l) => `  (${[l.code, l.libelle, l.description, l.ordre, l.systeme].map(sql).join(", ")})`)
    .join(",\n");
  const permissions = lignesPermissions()
    .map(
      (l) =>
        `  (${[
          l.code,
          l.module,
          l.action,
          l.libelle,
          l.sensible,
          l.attribuableIndividuellement,
          l.reserveeSuperAdmin,
        ]
          .map(sql)
          .join(", ")})`,
    )
    .join(",\n");
  return `-- Catalogue des modules et permissions (src/lib/authz/catalogue.ts).
INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
${modules}
ON CONFLICT ("code") DO UPDATE SET
  "libelle" = EXCLUDED."libelle",
  "description" = EXCLUDED."description",
  "ordre" = EXCLUDED."ordre",
  "systeme" = EXCLUDED."systeme",
  "updated_at" = CURRENT_TIMESTAMP;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
${permissions}
ON CONFLICT ("code") DO UPDATE SET
  "module" = EXCLUDED."module",
  "action" = EXCLUDED."action",
  "libelle" = EXCLUDED."libelle",
  "sensible" = EXCLUDED."sensible",
  "attribuable_individuellement" = EXCLUDED."attribuable_individuellement",
  "reservee_super_admin" = EXCLUDED."reservee_super_admin",
  "updated_at" = CURRENT_TIMESTAMP;
`;
}
