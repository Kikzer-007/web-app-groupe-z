import type { EntiteCode, Perimetre } from "@/generated/prisma/enums";
import { droitsDeFiche, type FicheDroits } from "@/lib/authz/chargement";
import {
  CATALOGUE_PERMISSIONS,
  CODES_MODULES,
  MODULES,
  permissionsDuModule,
  type CodeModule,
} from "@/lib/authz/catalogue";
import { PERMISSIONS_SUPER_ADMIN, type Droits } from "@/lib/authz/decider";
import { estPermission } from "@/lib/authz/permissions";

/**
 * Lecture des droits pour les écrans d'administration (FMS lot 0, étape 0.5) :
 * niveau par module (matrice), origine de chaque permission (fiche d'accès),
 * revue des accès (CSV). Fonctions pures ; le calcul des droits reste
 * `calculerDroits`, que l'on ne refait pas ici.
 */

type PermissionFonctionnelle = keyof typeof CATALOGUE_PERMISSIONS;

/**
 * Périmètres admis par module, miroir des contraintes CHECK de la base
 * (`role_perimetre`, `utilisateur_perimetre`). `equipe` arrive à l'étape 0.7,
 * `mandats_attribues` au lot 1 (module Mandats).
 */
export const PERIMETRES_ADMIS: Readonly<Partial<Record<CodeModule, readonly Perimetre[]>>> = {
  clients: ["entite", "clients_attribues", "propre"],
  administration: ["entite", "tout"],
  collaborateurs: ["propre", "equipe", "entite", "tout"],
  mandats: ["mandats_attribues", "equipe", "entite", "tout"],
};

export const LIBELLES_PERIMETRES: Readonly<Record<Perimetre, string>> = {
  tout: "Tout le groupe",
  entite: "Ses entités",
  equipe: "Son équipe",
  clients_attribues: "Clients attribués",
  mandats_attribues: "Mandats attribués",
  propre: "Ses propres données",
};

export function perimetreAdmis(module: string, perimetre: string): perimetre is Perimetre {
  const admis = PERIMETRES_ADMIS[module as CodeModule];
  return admis !== undefined && (admis as readonly string[]).includes(perimetre);
}

/** Fiche lue pour l'administration : droits, avec dates, motifs et auteurs. */
export type FicheAcces = Omit<FicheDroits, "permissions"> & {
  superAdmin?: boolean;
  permissions: readonly {
    permission: string;
    effet?: "octroi" | "restriction";
    motif?: string;
    createdAt?: Date;
    accordeePar?: { prenom: string; nom: string } | null;
  }[];
};

export type OrigineDroit =
  | { type: "role"; libelle: string }
  | { type: "octroi"; le?: Date; par?: string; motif?: string }
  | { type: "statut" };

export type DroitDetaille = {
  permission: PermissionFonctionnelle;
  module: CodeModule;
  /** Détenue au final (calculerDroits). */
  effectif: boolean;
  origines: OrigineDroit[];
  /** Restriction individuelle qui la retire. */
  restriction?: { le?: Date; par?: string; motif?: string };
  /** Module désactivé pour l'organisation. */
  moduleInactif: boolean;
};

const nomDe = (p?: { prenom: string; nom: string } | null) =>
  p ? `${p.prenom} ${p.nom}` : undefined;

/**
 * Chaque permission que la fiche touche (par un rôle actif, un octroi, le
 * statut ou une restriction), avec son origine et son effet final. Dans
 * l'ordre du catalogue.
 */
export function detaillerDroits(
  fiche: FicheAcces,
  modulesInactifs: readonly string[] = [],
): DroitDetaille[] {
  const droits = droitsDeFiche(fiche, modulesInactifs);
  const inactifs = new Set(modulesInactifs);
  const resultat: DroitDetaille[] = [];
  for (const permission of Object.keys(CATALOGUE_PERMISSIONS) as PermissionFonctionnelle[]) {
    const origines: OrigineDroit[] = [];
    for (const { role } of fiche.roles) {
      if (role.actif && role.permissions.some((p) => p.permission === permission)) {
        origines.push({ type: "role", libelle: role.libelle });
      }
    }
    const individuelles = fiche.permissions.filter((p) => p.permission === permission);
    const octroi = individuelles.find((p) => (p.effet ?? "octroi") === "octroi");
    if (octroi) {
      origines.push({
        type: "octroi",
        le: octroi.createdAt,
        par: nomDe(octroi.accordeePar),
        motif: octroi.motif,
      });
    }
    if (fiche.superAdmin && PERMISSIONS_SUPER_ADMIN.includes(permission)) {
      origines.push({ type: "statut" });
    }
    const restriction = individuelles.find((p) => p.effet === "restriction");
    if (origines.length === 0 && !restriction) {
      continue;
    }
    const codeModule = CATALOGUE_PERMISSIONS[permission].module;
    resultat.push({
      permission,
      module: codeModule,
      effectif: droits.permissions.includes(permission),
      origines,
      ...(restriction
        ? {
            restriction: {
              le: restriction.createdAt,
              par: nomDe(restriction.accordeePar),
              motif: restriction.motif,
            },
          }
        : {}),
      moduleInactif: inactifs.has(codeModule),
    });
  }
  return resultat;
}

export type NiveauModule = "aucun" | "lecture" | "gestion";

export type CaseMatrice = {
  niveau: NiveauModule;
  /** Une exception individuelle (octroi, restriction, périmètre) touche ce module. */
  personnalise: boolean;
  /** Périmètre hors défaut (« entite »), s'il y en a un. */
  perimetre?: Perimetre;
};

/**
 * Niveau d'un module : aucune permission ; lecture (seulement des actions
 * « consulter ») ; gestion (au moins une autre action).
 */
export function niveauModule(permissions: readonly string[], module: CodeModule): NiveauModule {
  const detenues = permissionsDuModule(module).filter((p) => permissions.includes(p));
  if (detenues.length === 0) {
    return "aucun";
  }
  return detenues.every((p) => CATALOGUE_PERMISSIONS[p].action === "consulter")
    ? "lecture"
    : "gestion";
}

/** Ligne de la matrice des accès : une case par module demandé. */
export function ligneMatrice(
  droits: Pick<Droits, "permissions" | "perimetres">,
  exceptions: {
    permissions: readonly { permission: string }[];
    perimetres?: readonly { module: string }[];
  },
  modules: readonly CodeModule[] = CODES_MODULES,
): Record<CodeModule, CaseMatrice> {
  const touches = new Set<string>([
    ...exceptions.permissions
      .map((p) => p.permission)
      .filter(estPermission)
      .map((p) => CATALOGUE_PERMISSIONS[p].module),
    ...(exceptions.perimetres ?? []).map((p) => p.module),
  ]);
  const ligne = {} as Record<CodeModule, CaseMatrice>;
  for (const code of modules) {
    const perimetre = droits.perimetres[code];
    ligne[code] = {
      niveau: niveauModule(droits.permissions, code),
      personnalise: touches.has(code),
      ...(perimetre ? { perimetre } : {}),
    };
  }
  return ligne;
}

export const LIBELLES_NIVEAUX: Readonly<Record<NiveauModule, string>> = {
  aucun: "Aucun accès",
  lecture: "Lecture",
  gestion: "Gestion",
};

/** Texte d'une origine, pour la fiche et l'export (« par le rôle Fiduciaire »). */
export function decrireOrigine(origine: OrigineDroit, formaterDate: (d: Date) => string): string {
  switch (origine.type) {
    case "role":
      return `par le rôle ${origine.libelle}`;
    case "statut":
      return "par le statut de super-administrateur";
    case "octroi":
      return [
        "octroi",
        origine.le ? `du ${formaterDate(origine.le)}` : null,
        origine.par ? `par ${origine.par}` : null,
      ]
        .filter(Boolean)
        .join(" ");
  }
}

/** Une ligne par collaborateur et par permission touchée. */
export type CollaborateurRevue = {
  email: string;
  prenom: string;
  nom: string;
  actif: boolean;
  superAdmin: boolean;
  derniereConnexion: Date | null;
  roles: readonly string[];
  entites: readonly EntiteCode[];
  perimetres: Readonly<Record<string, Perimetre>>;
  droits: readonly DroitDetaille[];
};

export const ENTETE_REVUE = [
  "E-mail",
  "Nom",
  "Prénom",
  "Compte",
  "Super-administrateur",
  "Dernière connexion",
  "Rôles",
  "Entités",
  "Module",
  "Permission",
  "Code",
  "Effective",
  "Origine",
  "Restriction",
  "Périmètre du module",
] as const;

/**
 * Revue des accès « qui a accès à quoi » (CSV). Un collaborateur sans aucune
 * permission garde une ligne, pour qu'aucun compte n'échappe à la revue.
 */
export function lignesRevueAcces(
  collaborateurs: readonly CollaborateurRevue[],
  formaterDate: (d: Date) => string,
): string[][] {
  const lignes: string[][] = [[...ENTETE_REVUE]];
  for (const c of collaborateurs) {
    const commun = [
      c.email,
      c.nom,
      c.prenom,
      c.actif ? "actif" : "inactif",
      c.superAdmin ? "oui" : "non",
      c.derniereConnexion ? formaterDate(c.derniereConnexion) : "jamais",
      c.roles.join(", "),
      c.entites.join(", "),
    ];
    if (c.droits.length === 0) {
      lignes.push([...commun, "", "", "", "", "", "", ""]);
      continue;
    }
    for (const d of c.droits) {
      lignes.push([
        ...commun,
        MODULES[d.module].libelle,
        CATALOGUE_PERMISSIONS[d.permission].libelle,
        d.permission,
        d.effectif ? "oui" : d.moduleInactif ? "non (module désactivé)" : "non",
        d.origines.map((o) => decrireOrigine(o, formaterDate)).join(" ; "),
        d.restriction ? `restreinte${d.restriction.motif ? ` (${d.restriction.motif})` : ""}` : "",
        LIBELLES_PERIMETRES[c.perimetres[d.module] ?? "entite"],
      ]);
    }
  }
  return lignes;
}

/** Cellule CSV (séparateur point-virgule, Excel fr-CH). */
export function celluleCsv(valeur: string): string {
  return /[;"\n\r]/.test(valeur) ? `"${valeur.replace(/"/g, '""')}"` : valeur;
}

/** Compte sans connexion depuis `jours` jours (ou jamais connecté). */
export function sansConnexionDepuis(
  derniereConnexion: Date | null,
  maintenant: Date,
  jours = 90,
): boolean {
  if (!derniereConnexion) {
    return true;
  }
  return maintenant.getTime() - derniereConnexion.getTime() > jours * 24 * 60 * 60 * 1000;
}
