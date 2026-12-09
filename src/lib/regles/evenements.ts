import { z } from "zod";
import type {
  ActionRegle,
  EntiteCode,
  SourceEvenement,
  StatutDeclenchement,
  StatutTraitement,
  TypeEvenement,
} from "@/generated/prisma/enums";
import { formaterMontant } from "@/lib/format";

/**
 * Événements métier (phase 3, étape 1) : types, libellés et schémas zod des
 * données portées par chaque type. Fonctions pures, testées dans
 * tests/unit/evenements.test.ts.
 *
 * Un événement vient de la web-app elle-même, d'une saisie sur la fiche ou,
 * plus tard, d'une synchronisation Windmill. Quelle que soit l'origine, ses
 * données passent par le schéma de son type avant d'être enregistrées.
 */

export const TYPES_EVENEMENT = [
  "salarie_entree",
  "salarie_sortie",
  "actif_immobilise",
  "chiffre_affaires_periode",
  "sinistre_annonce",
  "prime_facturee",
  "societe_creee",
  "mandat_fiduciaire_nouveau",
  "assurance_souscrite",
  "assurance_renouvelee",
  "audit_securite_realise",
  "materiel_facture",
  "ticket_classe",
] as const satisfies readonly TypeEvenement[];

export const LIBELLES_TYPE_EVENEMENT: Readonly<Record<TypeEvenement, string>> = {
  salarie_entree: "Entrée d'un salarié (paie)",
  salarie_sortie: "Sortie d'un salarié (paie)",
  actif_immobilise: "Nouvel actif immobilisé",
  chiffre_affaires_periode: "Chiffre d'affaires d'une période",
  sinistre_annonce: "Sinistre annoncé",
  prime_facturee: "Prime d'assurance facturée",
  societe_creee: "Société créée",
  mandat_fiduciaire_nouveau: "Nouveau mandat fiduciaire",
  assurance_souscrite: "Assurance souscrite",
  assurance_renouvelee: "Assurance renouvelée",
  audit_securite_realise: "Audit de sécurité réalisé",
  materiel_facture: "Matériel informatique facturé",
  ticket_classe: "Ticket classé",
};

/** Entité qui produit chaque type d'événement (le système maître correspondant). */
export const ENTITE_SOURCE_PAR_TYPE: Readonly<Record<TypeEvenement, EntiteCode>> = {
  salarie_entree: "fiduciaire",
  salarie_sortie: "fiduciaire",
  actif_immobilise: "fiduciaire",
  chiffre_affaires_periode: "fiduciaire",
  sinistre_annonce: "courtage",
  prime_facturee: "courtage",
  societe_creee: "fiduciaire",
  mandat_fiduciaire_nouveau: "fiduciaire",
  assurance_souscrite: "courtage",
  assurance_renouvelee: "courtage",
  audit_securite_realise: "informatique",
  materiel_facture: "informatique",
  ticket_classe: "informatique",
};

/** Système maître attendu pour chaque type quand l'événement vient d'une synchronisation. */
export const SOURCE_ATTENDUE_PAR_TYPE: Readonly<Record<TypeEvenement, SourceEvenement>> = {
  salarie_entree: "abacus",
  salarie_sortie: "abacus",
  actif_immobilise: "abacus",
  chiffre_affaires_periode: "abacus",
  sinistre_annonce: "brokinsoft",
  prime_facturee: "brokinsoft",
  societe_creee: "webapp",
  mandat_fiduciaire_nouveau: "webapp",
  assurance_souscrite: "brokinsoft",
  assurance_renouvelee: "brokinsoft",
  audit_securite_realise: "webapp",
  materiel_facture: "odoo",
  ticket_classe: "zammad",
};

export const LIBELLES_SOURCE_EVENEMENT: Readonly<Record<SourceEvenement, string>> = {
  webapp: "Web-app",
  saisie: "Saisie manuelle",
  abacus: "Abacus",
  brokinsoft: "Brokinsoft",
  odoo: "Odoo (Netzys)",
  zammad: "Zammad (Netzys)",
};

/** Types qu'un collaborateur peut saisir à la main (les événements `webapp` naissent dans l'application). */
export const TYPES_SAISISSABLES: readonly TypeEvenement[] = TYPES_EVENEMENT.filter(
  (t) => SOURCE_ATTENDUE_PAR_TYPE[t] !== "webapp" || t === "audit_securite_realise",
);

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texte = (max: number) => z.preprocess(vide, z.string().trim().min(1).max(max).optional());
const texteRequis = (max: number) => z.string().trim().min(1).max(max);
const montant = z.coerce.number().finite().min(0).max(1_000_000_000);
const montantPositif = z.coerce.number().finite().positive().max(1_000_000_000);
const entier = z.coerce.number().int().min(0).max(1_000_000);

/** « 2026-12-09 » ou « 09.12.2026 » → « 2026-12-09 » (les données restent du JSON). */
export const dateIso = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    const ch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v);
    const [a, m, j] = iso ? [iso[1], iso[2], iso[3]] : ch ? [ch[3], ch[2], ch[1]] : [];
    const chaine = a && m && j ? `${a}-${m}-${j}` : null;
    const date = chaine ? new Date(`${chaine}T00:00:00Z`) : null;
    if (
      !chaine ||
      !date ||
      Number.isNaN(date.getTime()) ||
      !date.toISOString().startsWith(chaine)
    ) {
      ctx.addIssue({ code: "custom", message: "Date invalide (JJ.MM.AAAA)" });
      return z.NEVER;
    }
    return chaine;
  });
const dateIsoOptionnelle = z.preprocess(vide, dateIso.optional());

/** Schéma des données de chaque type. Les clés sont figées : le moteur les lit par nom. */
export const SCHEMAS_DONNEES = {
  salarie_entree: z.object({
    nom: texteRequis(120),
    matricule: texte(40),
    dateEntree: dateIso,
    tauxActivite: z.preprocess(vide, z.coerce.number().min(1).max(100).optional()),
    salaireAnnuel: z.preprocess(vide, montant.optional()),
    /** Effectif après l'entrée, quand la paie le fournit : 1 = premier salarié. */
    nombreSalariesApres: z.preprocess(vide, z.coerce.number().int().min(1).max(100_000).optional()),
  }),
  salarie_sortie: z.object({
    nom: texteRequis(120),
    matricule: texte(40),
    dateSortie: dateIso,
    nombreSalariesApres: z.preprocess(vide, entier.optional()),
  }),
  actif_immobilise: z.object({
    libelle: texteRequis(200),
    valeur: montantPositif,
    dateAcquisition: dateIso,
    categorie: texte(80),
  }),
  chiffre_affaires_periode: z.object({
    /** Période lisible : « 2026 », « 2026-T3 », « 2026-09 ». */
    periode: texteRequis(20),
    montant,
    montantPrecedent: z.preprocess(vide, montant.optional()),
  }),
  sinistre_annonce: z.object({
    numeroSinistre: texte(60),
    numeroPolice: texte(60),
    branche: texte(80),
    dateSinistre: dateIso,
    montantAnnonce: montant,
    description: texte(1000),
  }),
  prime_facturee: z.object({
    numeroPolice: texte(60),
    assureur: texte(120),
    branche: texte(80),
    montant: montantPositif,
    dateFacture: dateIso,
    echeancePaiement: dateIsoOptionnelle,
    reference: texte(80),
  }),
  societe_creee: z.object({
    raisonSociale: texte(200),
    formeJuridique: texte(40),
    dateCreation: dateIsoOptionnelle,
  }),
  mandat_fiduciaire_nouveau: z.object({
    services: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    depuis: dateIsoOptionnelle,
  }),
  assurance_souscrite: z.object({
    numeroPolice: texte(60),
    assureur: texte(120),
    /** Branche libre ; « cyber » déclenche l'audit de sécurité. */
    branche: texteRequis(80),
    debut: dateIsoOptionnelle,
    echeance: dateIsoOptionnelle,
    primeAnnuelle: z.preprocess(vide, montant.optional()),
  }),
  assurance_renouvelee: z.object({
    numeroPolice: texte(60),
    assureur: texte(120),
    branche: texteRequis(80),
    echeance: dateIsoOptionnelle,
    primeAnnuelle: z.preprocess(vide, montant.optional()),
  }),
  audit_securite_realise: z.object({
    date: dateIso,
    resultat: texte(1000),
    score: z.preprocess(vide, z.coerce.number().int().min(0).max(100).optional()),
  }),
  materiel_facture: z.object({
    numeroFacture: texte(60),
    montant: montantPositif,
    dateFacture: dateIso,
    description: texte(500),
    nombrePostes: z.preprocess(vide, entier.optional()),
  }),
  ticket_classe: z.object({
    numeroTicket: texteRequis(40),
    titre: texte(200),
    /** Classement libre ; « incident_securite » alerte le courtier. */
    classement: texteRequis(80),
    date: dateIsoOptionnelle,
    url: z.preprocess(vide, z.url().max(500).optional()),
  }),
} as const satisfies Record<TypeEvenement, z.ZodType>;

export type DonneesEvenement<T extends TypeEvenement> = z.output<(typeof SCHEMAS_DONNEES)[T]>;

export type ResultatValidation =
  { ok: true; donnees: Record<string, unknown> } | { ok: false; erreurs: Record<string, string> };

/** Valide les données d'un événement selon son type ; erreurs par champ, lisibles. */
export function validerDonnees(type: TypeEvenement, donnees: unknown): ResultatValidation {
  const resultat = SCHEMAS_DONNEES[type].safeParse(donnees ?? {});
  if (resultat.success) {
    return { ok: true, donnees: resultat.data as Record<string, unknown> };
  }
  const erreurs: Record<string, string> = {};
  for (const issue of resultat.error.issues) {
    const chemin = issue.path.map(String).join(".") || "_";
    erreurs[chemin] ??= issue.message;
  }
  return { ok: false, erreurs };
}

/** Phrase courte qui décrit un événement dans les listes et les tâches créées. */
export function resumerEvenement(type: TypeEvenement, donnees: Record<string, unknown>): string {
  const d = donnees as Record<string, string | number | string[] | undefined>;
  const chf = (v: unknown) => (typeof v === "number" ? formaterMontant(v, { devise: true }) : "");
  switch (type) {
    case "salarie_entree":
      return `Entrée de ${d["nom"]} le ${dateSuisse(d["dateEntree"])}`;
    case "salarie_sortie":
      return `Sortie de ${d["nom"]} le ${dateSuisse(d["dateSortie"])}`;
    case "actif_immobilise":
      return `${d["libelle"]} (${chf(d["valeur"])})`;
    case "chiffre_affaires_periode":
      return `Chiffre d'affaires ${d["periode"]} : ${chf(d["montant"])}`;
    case "sinistre_annonce":
      return `Sinistre du ${dateSuisse(d["dateSinistre"])} : ${chf(d["montantAnnonce"])}`;
    case "prime_facturee":
      return `Prime ${d["assureur"] ?? ""} ${chf(d["montant"])}`.replace(/\s+/g, " ").trim();
    case "societe_creee":
      return `Société créée${d["raisonSociale"] ? ` : ${d["raisonSociale"]}` : ""}`;
    case "mandat_fiduciaire_nouveau":
      return `Nouveau mandat fiduciaire${Array.isArray(d["services"]) && d["services"].length ? ` (${d["services"].join(", ")})` : ""}`;
    case "assurance_souscrite":
      return `Assurance ${d["branche"]} souscrite`;
    case "assurance_renouvelee":
      return `Assurance ${d["branche"]} renouvelée`;
    case "audit_securite_realise":
      return `Audit de sécurité du ${dateSuisse(d["date"])}`;
    case "materiel_facture":
      return `Matériel facturé : ${chf(d["montant"])}`;
    case "ticket_classe":
      return `Ticket ${d["numeroTicket"]} classé « ${d["classement"]} »`;
  }
}

function dateSuisse(v: unknown): string {
  if (typeof v !== "string") return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : v;
}

/** Clé d'idempotence d'une saisie manuelle : unique par saisie, jamais rejouée. */
export function cleSaisie(uuid: string): string {
  return `saisie:${uuid}`;
}

export const LIBELLES_STATUT_TRAITEMENT: Readonly<Record<StatutTraitement, string>> = {
  a_traiter: "À traiter",
  traite: "Traité",
  erreur: "Erreur",
};

export const LIBELLES_STATUT_DECLENCHEMENT: Readonly<Record<StatutDeclenchement, string>> = {
  cree: "Déclenchée",
  ignore_sans_consentement: "Ignorée : pas de consentement",
  ignore_condition: "Ignorée : condition non remplie",
  ignore_doublon: "Ignorée : doublon",
  ignore_inactive: "Ignorée : règle inactive",
  erreur: "Erreur",
};

export const LIBELLES_ACTION_REGLE: Readonly<Record<ActionRegle, string>> = {
  opportunite: "Opportunité",
  tache: "Tâche",
  alerte: "Alerte",
  piece_validation: "Pièce à valider",
};
