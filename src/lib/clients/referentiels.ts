import type {
  ClientEntiteStatut,
  ClientStatut,
  ConsentementStatut,
  DocumentCategorie,
  EntiteCode,
  FormeJuridique,
  Langue,
  Sensibilite,
  SystemeExterne,
  TypeLien,
} from "@/generated/prisma/enums";

/**
 * Listes métier de la phase 1, validées le 08.12.2026 (docs/questions.md Q17).
 * Codes stables en base, libellés ici. Fonctions pures, sans dépendance serveur.
 */

export const SERVICES_PAR_ENTITE: Readonly<
  Record<EntiteCode, ReadonlyArray<{ code: string; libelle: string }>>
> = {
  courtage: [
    { code: "assurances_personnes", libelle: "Assurances de personnes" },
    { code: "assurances_choses", libelle: "Assurances de choses" },
    { code: "prevoyance_lpp", libelle: "Prévoyance LPP" },
    { code: "hypotheques", libelle: "Hypothèques" },
  ],
  fiduciaire: [
    { code: "comptabilite", libelle: "Comptabilité" },
    { code: "fiscalite", libelle: "Fiscalité" },
    { code: "salaires", libelle: "Salaires" },
    { code: "revision", libelle: "Révision" },
    { code: "conseil", libelle: "Conseil" },
  ],
  informatique: [
    { code: "infogerance", libelle: "Infogérance" },
    { code: "materiel", libelle: "Matériel" },
    { code: "cloud_m365", libelle: "Cloud et Microsoft 365" },
    { code: "securite", libelle: "Sécurité" },
    { code: "developpement", libelle: "Développement" },
  ],
};

export function servicesValides(entite: EntiteCode, codes: readonly string[]): boolean {
  const connus = new Set(SERVICES_PAR_ENTITE[entite].map((s) => s.code));
  return codes.every((c) => connus.has(c));
}

export const LIBELLES_TYPE_LIEN: Readonly<Record<TypeLien, string>> = {
  dirigeant: "Dirigeant",
  associe: "Associé",
  conjoint: "Conjoint",
  parent: "Parent",
  enfant: "Enfant",
  societe_mere: "Société mère",
  filiale: "Filiale",
  representant: "Représentant",
  autre: "Autre",
};

export const LIBELLES_CATEGORIE_DOCUMENT: Readonly<Record<DocumentCategorie, string>> = {
  identite: "Identité",
  contrat: "Contrat",
  police: "Police d'assurance",
  correspondance: "Correspondance",
  comptable: "Comptable",
  fiscal: "Fiscal",
  salaire: "Salaire",
  sante: "Santé",
  consentement: "Consentement",
  autre: "Autre",
};

/** Sensibilité par défaut d'une catégorie (modifiable au dépôt, jamais vers « normale » pour salaire, fiscal, santé). */
export const SENSIBILITE_PAR_CATEGORIE: Readonly<Record<DocumentCategorie, Sensibilite>> = {
  identite: "normale",
  contrat: "normale",
  police: "normale",
  correspondance: "normale",
  comptable: "normale",
  fiscal: "fiscal",
  salaire: "salaire",
  sante: "sante",
  consentement: "normale",
  autre: "normale",
};

export const LIBELLES_SENSIBILITE: Readonly<Record<Sensibilite, string>> = {
  normale: "Normale",
  sante: "Santé",
  salaire: "Salaire",
  fiscal: "Fiscal",
};

export const LIBELLES_FORME_JURIDIQUE: Readonly<Record<FormeJuridique, string>> = {
  entreprise_individuelle: "Entreprise individuelle",
  sarl: "Sàrl",
  sa: "SA",
  snc: "SNC",
  societe_commandite: "Société en commandite",
  societe_commandite_actions: "Société en commandite par actions",
  cooperative: "Société coopérative",
  association: "Association",
  fondation: "Fondation",
  succursale: "Succursale",
  entreprise_publique: "Entreprise publique",
  autre: "Autre",
};

export const LIBELLES_LANGUE: Readonly<Record<Langue, string>> = {
  fr: "Français",
  de: "Allemand",
  it: "Italien",
  en: "Anglais",
};

export const LIBELLES_STATUT_CLIENT: Readonly<Record<ClientStatut, string>> = {
  // Statut déduit des services (FMS lot 5, étape 5.3) : les prospects ont leur propre liste.
  prospect: "Sans service actif",
  actif: "Actif",
  inactif: "Inactif",
  efface: "Effacé",
};

export const LIBELLES_STATUT_CLIENT_ENTITE: Readonly<Record<ClientEntiteStatut, string>> = {
  souhaite: "Souhaité",
  actif: "Actif",
  termine: "Terminé",
};

export const LIBELLES_STATUT_CONSENTEMENT: Readonly<Record<ConsentementStatut, string>> = {
  a_signer: "À signer",
  signe: "Signé",
  refuse: "Refusé",
  revoque: "Révoqué",
};

export const LIBELLES_SYSTEME_EXTERNE: Readonly<Record<SystemeExterne, string>> = {
  brokinsoft: "Brokinsoft",
  abacus: "Abacus",
  odoo: "Odoo",
  zammad: "Zammad",
};
