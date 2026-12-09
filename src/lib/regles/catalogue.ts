import type { ActionRegle, EntiteCode, TypeEvenement } from "@/generated/prisma/enums";

/**
 * Règles de départ (phase 3, brief §2) : définition de référence, chargée par
 * le seed et utilisée par les tests. Les seuils par défaut viennent de Q32 ;
 * ils sont ensuite modifiables dans l'écran « Règles d'automatisation » et
 * stockés dans `regle.parametres`. Une règle à deux cibles (matériel facturé)
 * est modélisée par deux règles liées, chacune vers une entité.
 *
 * Le code est stable : le moteur (src/lib/regles) y rattache sa condition et
 * son action. Changer un code casse les déclenchements historiques.
 */

export type DefinitionRegle = {
  code: string;
  libelle: string;
  description: string;
  typeEvenement: TypeEvenement;
  entiteSource: EntiteCode;
  entiteCible: EntiteCode;
  action: ActionRegle;
  /** Seuils et options : valeurs JSON simples, validées par le schéma de la règle (étape 2). */
  parametres: Record<string, string | number | boolean | string[]>;
  ordre: number;
  /** Faux : la règle est chargée désactivée (action pas encore disponible). */
  activeParDefaut?: boolean;
};

export const CATALOGUE_REGLES: readonly DefinitionRegle[] = [
  {
    code: "premier_salarie_assurances",
    libelle: "Premier salarié → LAA, LPP, perte de gain",
    description:
      "À l'engagement du premier salarié (paie Abacus), le courtage reçoit une opportunité par couverture obligatoire ou usuelle : LAA, LPP, perte de gain maladie.",
    typeEvenement: "salarie_entree",
    entiteSource: "fiduciaire",
    entiteCible: "courtage",
    action: "opportunite",
    parametres: {
      service: "assurances_personnes",
      couvertures: ["LAA", "LPP", "Perte de gain maladie"],
    },
    ordre: 10,
  },
  {
    code: "mouvement_salarie_annonce_lpp_laa",
    libelle: "Entrée ou sortie de salarié → annonce LPP et LAA",
    description:
      "Chaque entrée ou sortie de salarié crée une tâche d'annonce à la caisse LPP et à l'assureur LAA pour le courtier du client.",
    typeEvenement: "salarie_entree",
    entiteSource: "fiduciaire",
    entiteCible: "courtage",
    action: "tache",
    parametres: { delaiJours: 10, priorite: "normale" },
    ordre: 20,
  },
  {
    code: "sortie_salarie_annonce_lpp_laa",
    libelle: "Sortie de salarié → annonce LPP et LAA",
    description:
      "Même règle que l'entrée, déclenchée par la sortie : annonce de sortie à la caisse LPP et à l'assureur LAA.",
    typeEvenement: "salarie_sortie",
    entiteSource: "fiduciaire",
    entiteCible: "courtage",
    action: "tache",
    parametres: { delaiJours: 10, priorite: "normale" },
    ordre: 21,
  },
  {
    code: "actif_immobilise_assurance_bien",
    libelle: "Nouvel actif immobilisé → assurance du bien",
    description:
      "Un actif immobilisé d'une valeur au moins égale au seuil crée une opportunité d'assurance de choses pour le courtage.",
    typeEvenement: "actif_immobilise",
    entiteSource: "fiduciaire",
    entiteCible: "courtage",
    action: "opportunite",
    parametres: { seuilValeur: 5000, service: "assurances_choses" },
    ordre: 30,
  },
  {
    code: "hausse_chiffre_affaires_sommes_assurees",
    libelle: "Hausse du chiffre d'affaires → revue des sommes assurées",
    description:
      "Quand le chiffre d'affaires d'une période dépasse celui de la période comparable d'au moins le pourcentage fixé, le courtier reçoit une tâche de revue des sommes assurées.",
    typeEvenement: "chiffre_affaires_periode",
    entiteSource: "fiduciaire",
    entiteCible: "courtage",
    action: "tache",
    parametres: { haussePourcent: 20, delaiJours: 30, priorite: "normale" },
    ordre: 40,
  },
  {
    code: "sinistre_important_alerte_fiduciaire",
    libelle: "Sinistre important → alerte au fiduciaire",
    description:
      "Un sinistre annoncé pour un montant au moins égal au seuil alerte le fiduciaire du client (incidence comptable et fiscale).",
    typeEvenement: "sinistre_annonce",
    entiteSource: "courtage",
    entiteCible: "fiduciaire",
    action: "alerte",
    parametres: { seuilMontant: 20000 },
    ordre: 50,
  },
  {
    code: "prime_facturee_piece_comptable",
    libelle: "Prime facturée → pièce comptable à valider",
    description:
      "Chaque prime facturée par Brokinsoft propose une pièce comptable dans la file de validation de la fiduciaire (client avec mandat comptabilité).",
    typeEvenement: "prime_facturee",
    entiteSource: "courtage",
    entiteCible: "fiduciaire",
    action: "piece_validation",
    parametres: {
      compteDebit: "6300",
      compteCredit: "2000",
      codeTva: "exonere",
      exigerMandatComptabilite: true,
    },
    ordre: 60,
    // La file de validation arrive à l'étape 6 : la règle existe, désactivée.
    activeParDefaut: false,
  },
  {
    code: "nouvelle_societe_forfait_netzys",
    libelle: "Société créée → forfait informatique Netzys",
    description:
      "La création d'une société cliente propose à Netzys le forfait informatique : postes, Microsoft 365 ou kSuite, sauvegarde, sécurité.",
    typeEvenement: "societe_creee",
    entiteSource: "fiduciaire",
    entiteCible: "informatique",
    action: "opportunite",
    parametres: { service: "infogerance" },
    ordre: 70,
  },
  {
    code: "nouveau_mandat_forfait_netzys",
    libelle: "Nouveau mandat fiduciaire → forfait informatique Netzys",
    description:
      "Même proposition de forfait informatique quand un mandat fiduciaire devient actif.",
    typeEvenement: "mandat_fiduciaire_nouveau",
    entiteSource: "fiduciaire",
    entiteCible: "informatique",
    action: "opportunite",
    parametres: { service: "infogerance" },
    ordre: 71,
  },
  {
    code: "entree_salarie_poste_travail",
    libelle: "Entrée d'un salarié → poste de travail et comptes",
    description:
      "L'entrée d'un salarié (paie Abacus) crée pour Netzys la tâche de préparation du poste de travail et des comptes, trois jours avant la date d'entrée.",
    typeEvenement: "salarie_entree",
    entiteSource: "fiduciaire",
    entiteCible: "informatique",
    action: "tache",
    parametres: { joursAvant: 3, exigerServiceInformatique: true, priorite: "haute" },
    ordre: 80,
  },
  {
    code: "sortie_salarie_retrait_acces",
    libelle: "Sortie d'un salarié → retrait des accès",
    description:
      "La sortie d'un salarié crée pour Netzys la tâche de retrait des accès, le jour du départ.",
    typeEvenement: "salarie_sortie",
    entiteSource: "fiduciaire",
    entiteCible: "informatique",
    action: "tache",
    parametres: { joursAvant: 0, exigerServiceInformatique: true, priorite: "haute" },
    ordre: 81,
  },
  {
    code: "assurance_cyber_audit_securite",
    libelle: "Assurance cyber souscrite ou renouvelée → audit de sécurité",
    description:
      "Une assurance de la branche cyber souscrite ou renouvelée propose à Netzys un audit de sécurité.",
    typeEvenement: "assurance_souscrite",
    entiteSource: "courtage",
    entiteCible: "informatique",
    action: "opportunite",
    parametres: { branches: ["cyber"], service: "securite" },
    ordre: 90,
  },
  {
    code: "assurance_cyber_renouvelee_audit_securite",
    libelle: "Assurance cyber renouvelée → audit de sécurité",
    description: "Même proposition d'audit de sécurité au renouvellement d'une assurance cyber.",
    typeEvenement: "assurance_renouvelee",
    entiteSource: "courtage",
    entiteCible: "informatique",
    action: "opportunite",
    parametres: { branches: ["cyber"], service: "securite" },
    ordre: 91,
  },
  {
    code: "audit_securite_assurance_cyber",
    libelle: "Audit de sécurité réalisé → assurance cyber",
    description: "Un audit de sécurité Netzys réalisé propose au courtier une assurance cyber.",
    typeEvenement: "audit_securite_realise",
    entiteSource: "informatique",
    entiteCible: "courtage",
    action: "opportunite",
    parametres: { service: "assurances_choses" },
    ordre: 100,
  },
  {
    code: "materiel_facture_assurance_choses",
    libelle: "Matériel facturé → mise à jour de l'assurance choses",
    description:
      "Du matériel informatique facturé par Netzys pour un montant au moins égal au seuil crée une tâche de mise à jour de l'assurance de choses chez le courtier.",
    typeEvenement: "materiel_facture",
    entiteSource: "informatique",
    entiteCible: "courtage",
    action: "tache",
    parametres: { seuilMontant: 2000, delaiJours: 15, priorite: "normale" },
    ordre: 110,
  },
  {
    code: "materiel_facture_immobilisation",
    libelle: "Matériel facturé → immobilisation chez le fiduciaire",
    description:
      "Le même matériel facturé crée chez le fiduciaire la tâche d'immobilisation du bien.",
    typeEvenement: "materiel_facture",
    entiteSource: "informatique",
    entiteCible: "fiduciaire",
    action: "tache",
    parametres: { seuilMontant: 2000, delaiJours: 15, priorite: "normale" },
    ordre: 111,
  },
  {
    code: "ticket_incident_securite_sinistre_cyber",
    libelle: "Ticket « incident de sécurité » → alerte au courtier",
    description:
      "Un ticket Zammad classé incident de sécurité alerte le courtier pour une éventuelle déclaration de sinistre cyber.",
    typeEvenement: "ticket_classe",
    entiteSource: "informatique",
    entiteCible: "courtage",
    action: "alerte",
    parametres: { classements: ["incident_securite"] },
    ordre: 120,
  },
];

export function definitionRegle(code: string): DefinitionRegle | undefined {
  return CATALOGUE_REGLES.find((r) => r.code === code);
}
