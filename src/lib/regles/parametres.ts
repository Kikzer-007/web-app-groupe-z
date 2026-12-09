import { z } from "zod";

/**
 * Paramètres des règles d'automatisation (phase 3, étape 2) : un schéma zod
 * par code de règle, qui valide ce que l'écran « Règles d'automatisation »
 * enregistre dans `regle.parametres` et ce que le moteur lit. Chaque champ
 * porte son libellé et son unité pour l'écran. Fonctions pures.
 */

export type DescriptionParametre = {
  libelle: string;
  unite?: "CHF" | "%" | "jours" | "liste" | "oui/non" | "texte";
};

const priorite = z.enum(["basse", "normale", "haute"]).default("normale");
const montantSeuil = z.coerce.number().finite().min(0).max(1_000_000_000);
const jours = z.coerce.number().int().min(0).max(3650);
const liste = z.array(z.string().trim().min(1).max(80)).min(1).max(20);
const service = z.string().trim().min(1).max(40);

export const SCHEMAS_PARAMETRES = {
  premier_salarie_assurances: z.object({
    service,
    couvertures: liste,
  }),
  mouvement_salarie_annonce_lpp_laa: z.object({ delaiJours: jours, priorite }),
  sortie_salarie_annonce_lpp_laa: z.object({ delaiJours: jours, priorite }),
  actif_immobilise_assurance_bien: z.object({ seuilValeur: montantSeuil, service }),
  hausse_chiffre_affaires_sommes_assurees: z.object({
    haussePourcent: z.coerce.number().finite().min(0).max(10_000),
    delaiJours: jours,
    priorite,
  }),
  sinistre_important_alerte_fiduciaire: z.object({ seuilMontant: montantSeuil }),
  prime_facturee_piece_comptable: z.object({
    compteDebit: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, "Numéro de compte (4 à 8 chiffres)"),
    compteCredit: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, "Numéro de compte (4 à 8 chiffres)"),
    codeTva: z.string().trim().min(1).max(20),
    exigerMandatComptabilite: z.coerce.boolean().default(true),
  }),
  nouvelle_societe_forfait_netzys: z.object({ service }),
  nouveau_mandat_forfait_netzys: z.object({ service }),
  entree_salarie_poste_travail: z.object({
    joursAvant: jours,
    exigerServiceInformatique: z.coerce.boolean().default(true),
    priorite,
  }),
  sortie_salarie_retrait_acces: z.object({
    joursAvant: jours,
    exigerServiceInformatique: z.coerce.boolean().default(true),
    priorite,
  }),
  assurance_cyber_audit_securite: z.object({ branches: liste, service }),
  assurance_cyber_renouvelee_audit_securite: z.object({ branches: liste, service }),
  audit_securite_assurance_cyber: z.object({ service }),
  materiel_facture_assurance_choses: z.object({
    seuilMontant: montantSeuil,
    delaiJours: jours,
    priorite,
  }),
  materiel_facture_immobilisation: z.object({
    seuilMontant: montantSeuil,
    delaiJours: jours,
    priorite,
  }),
  ticket_incident_securite_sinistre_cyber: z.object({ classements: liste }),
} as const satisfies Record<string, z.ZodType>;

export type CodeRegle = keyof typeof SCHEMAS_PARAMETRES;
export type Parametres<C extends CodeRegle> = z.output<(typeof SCHEMAS_PARAMETRES)[C]>;

export const CODES_REGLES = Object.keys(SCHEMAS_PARAMETRES) as readonly CodeRegle[];

export function estCodeRegle(code: string): code is CodeRegle {
  return Object.hasOwn(SCHEMAS_PARAMETRES, code);
}

/** Libellés et unités des paramètres, pour l'écran des règles. */
export const DESCRIPTIONS_PARAMETRES: Readonly<Record<string, DescriptionParametre>> = {
  service: { libelle: "Service proposé (catalogue de l'entité cible)", unite: "texte" },
  couvertures: {
    libelle: "Couvertures proposées (une opportunité par couverture)",
    unite: "liste",
  },
  delaiJours: { libelle: "Délai de la tâche après l'événement", unite: "jours" },
  joursAvant: { libelle: "Avance de la tâche sur la date de l'événement", unite: "jours" },
  priorite: { libelle: "Priorité de la tâche", unite: "texte" },
  seuilValeur: { libelle: "Valeur minimale de l'actif", unite: "CHF" },
  seuilMontant: { libelle: "Montant minimal", unite: "CHF" },
  haussePourcent: { libelle: "Hausse minimale par rapport à la période précédente", unite: "%" },
  compteDebit: { libelle: "Compte à débiter", unite: "texte" },
  compteCredit: { libelle: "Compte à créditer", unite: "texte" },
  codeTva: { libelle: "Code TVA", unite: "texte" },
  exigerMandatComptabilite: {
    libelle: "Seulement si le client a le mandat comptabilité",
    unite: "oui/non",
  },
  exigerServiceInformatique: {
    libelle: "Seulement si le client a un service informatique actif",
    unite: "oui/non",
  },
  branches: { libelle: "Branches d'assurance concernées", unite: "liste" },
  classements: { libelle: "Classements de ticket concernés", unite: "liste" },
};

export type ResultatParametres<C extends CodeRegle = CodeRegle> =
  { ok: true; parametres: Parametres<C> } | { ok: false; erreurs: Record<string, string> };

/** Valide les paramètres d'une règle connue ; erreurs par champ. */
export function validerParametres<C extends CodeRegle>(
  code: C,
  parametres: unknown,
): ResultatParametres<C> {
  const resultat = SCHEMAS_PARAMETRES[code].safeParse(parametres ?? {});
  if (resultat.success) {
    return { ok: true, parametres: resultat.data as Parametres<C> };
  }
  const erreurs: Record<string, string> = {};
  for (const issue of resultat.error.issues) {
    const chemin = issue.path.map(String).join(".") || "_";
    erreurs[chemin] ??= issue.message;
  }
  return { ok: false, erreurs };
}
