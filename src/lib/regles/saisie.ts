import type { EntiteCode, TypeEvenement } from "@/generated/prisma/enums";
import {
  ENTITE_SOURCE_PAR_TYPE,
  SCHEMAS_DONNEES,
  TYPES_SAISISSABLES,
  validerDonnees,
  type ResultatValidation,
} from "./evenements";
import {
  DESCRIPTIONS_PARAMETRES,
  SCHEMAS_PARAMETRES,
  validerParametres,
  type CodeRegle,
  type ResultatParametres,
} from "./parametres";

/**
 * Saisie d'un événement sur la fiche et des paramètres d'une règle (phase 3,
 * étape 3) : description des champs pour les formulaires sans JavaScript et
 * lecture d'un `FormData` vers les schémas zod. Fonctions pures.
 */

export type ChampSaisie = {
  nom: string;
  libelle: string;
  type: "texte" | "texte_long" | "nombre" | "montant" | "date" | "liste" | "url";
  requis?: boolean;
  aide?: string;
};

const nom = (libelle = "Nom du salarié"): ChampSaisie => ({
  nom: "nom",
  libelle,
  type: "texte",
  requis: true,
});

/** Champs de chaque type saisissable, dans l'ordre du formulaire (clés = schéma zod du type). */
export const CHAMPS_SAISIE: Readonly<Record<TypeEvenement, readonly ChampSaisie[]>> = {
  salarie_entree: [
    nom(),
    { nom: "matricule", libelle: "Matricule", type: "texte" },
    { nom: "dateEntree", libelle: "Date d'entrée", type: "date", requis: true },
    { nom: "tauxActivite", libelle: "Taux d'activité (%)", type: "nombre" },
    { nom: "salaireAnnuel", libelle: "Salaire annuel (CHF)", type: "montant" },
    {
      nom: "nombreSalariesApres",
      libelle: "Effectif après l'entrée",
      type: "nombre",
      aide: "1 = premier salarié. Vide : le moteur regarde les entrées déjà connues.",
    },
  ],
  salarie_sortie: [
    nom(),
    { nom: "matricule", libelle: "Matricule", type: "texte" },
    { nom: "dateSortie", libelle: "Date de sortie", type: "date", requis: true },
    { nom: "nombreSalariesApres", libelle: "Effectif après la sortie", type: "nombre" },
  ],
  actif_immobilise: [
    { nom: "libelle", libelle: "Libellé de l'actif", type: "texte", requis: true },
    { nom: "valeur", libelle: "Valeur (CHF)", type: "montant", requis: true },
    { nom: "dateAcquisition", libelle: "Date d'acquisition", type: "date", requis: true },
    { nom: "categorie", libelle: "Catégorie", type: "texte" },
  ],
  chiffre_affaires_periode: [
    {
      nom: "periode",
      libelle: "Période",
      type: "texte",
      requis: true,
      aide: "Ex. 2026, 2026-T3, 2026-09.",
    },
    { nom: "montant", libelle: "Chiffre d'affaires (CHF)", type: "montant", requis: true },
    {
      nom: "montantPrecedent",
      libelle: "Période de comparaison (CHF)",
      type: "montant",
      aide: "Vide : le moteur compare au dernier chiffre d'affaires connu.",
    },
  ],
  sinistre_annonce: [
    { nom: "numeroSinistre", libelle: "Numéro de sinistre", type: "texte" },
    { nom: "numeroPolice", libelle: "Numéro de police", type: "texte" },
    { nom: "branche", libelle: "Branche", type: "texte" },
    { nom: "dateSinistre", libelle: "Date du sinistre", type: "date", requis: true },
    { nom: "montantAnnonce", libelle: "Montant annoncé (CHF)", type: "montant", requis: true },
    { nom: "description", libelle: "Description", type: "texte_long" },
  ],
  prime_facturee: [
    { nom: "numeroPolice", libelle: "Numéro de police", type: "texte" },
    { nom: "assureur", libelle: "Assureur", type: "texte" },
    { nom: "branche", libelle: "Branche", type: "texte" },
    { nom: "montant", libelle: "Montant (CHF)", type: "montant", requis: true },
    { nom: "dateFacture", libelle: "Date de facture", type: "date", requis: true },
    { nom: "echeancePaiement", libelle: "Échéance de paiement", type: "date" },
    { nom: "reference", libelle: "Référence", type: "texte" },
  ],
  societe_creee: [
    { nom: "raisonSociale", libelle: "Raison sociale", type: "texte" },
    { nom: "formeJuridique", libelle: "Forme juridique", type: "texte" },
    { nom: "dateCreation", libelle: "Date de création", type: "date" },
  ],
  mandat_fiduciaire_nouveau: [
    { nom: "services", libelle: "Services du mandat", type: "liste" },
    { nom: "depuis", libelle: "Depuis le", type: "date" },
  ],
  assurance_souscrite: [
    { nom: "numeroPolice", libelle: "Numéro de police", type: "texte" },
    { nom: "assureur", libelle: "Assureur", type: "texte" },
    {
      nom: "branche",
      libelle: "Branche",
      type: "texte",
      requis: true,
      aide: "« cyber » propose un audit de sécurité.",
    },
    { nom: "debut", libelle: "Début", type: "date" },
    { nom: "echeance", libelle: "Échéance", type: "date" },
    { nom: "primeAnnuelle", libelle: "Prime annuelle (CHF)", type: "montant" },
  ],
  assurance_renouvelee: [
    { nom: "numeroPolice", libelle: "Numéro de police", type: "texte" },
    { nom: "assureur", libelle: "Assureur", type: "texte" },
    { nom: "branche", libelle: "Branche", type: "texte", requis: true },
    { nom: "echeance", libelle: "Échéance", type: "date" },
    { nom: "primeAnnuelle", libelle: "Prime annuelle (CHF)", type: "montant" },
  ],
  audit_securite_realise: [
    { nom: "date", libelle: "Date de l'audit", type: "date", requis: true },
    { nom: "resultat", libelle: "Résultat", type: "texte_long" },
    { nom: "score", libelle: "Score (0 à 100)", type: "nombre" },
  ],
  materiel_facture: [
    { nom: "numeroFacture", libelle: "Numéro de facture", type: "texte" },
    { nom: "montant", libelle: "Montant (CHF)", type: "montant", requis: true },
    { nom: "dateFacture", libelle: "Date de facture", type: "date", requis: true },
    { nom: "description", libelle: "Description", type: "texte_long" },
    { nom: "nombrePostes", libelle: "Nombre de postes", type: "nombre" },
  ],
  ticket_classe: [
    { nom: "numeroTicket", libelle: "Numéro de ticket", type: "texte", requis: true },
    { nom: "titre", libelle: "Titre du ticket", type: "texte" },
    {
      nom: "classement",
      libelle: "Classement",
      type: "texte",
      requis: true,
      aide: "« incident_securite » alerte le courtier.",
    },
    { nom: "date", libelle: "Date", type: "date" },
    { nom: "url", libelle: "Lien vers le ticket", type: "url" },
  ],
};

/** Champ de date qui fixe « survenu le » ; sinon la date du jour. */
export const CHAMP_DATE_PAR_TYPE: Readonly<Partial<Record<TypeEvenement, string>>> = {
  salarie_entree: "dateEntree",
  salarie_sortie: "dateSortie",
  actif_immobilise: "dateAcquisition",
  sinistre_annonce: "dateSinistre",
  prime_facturee: "dateFacture",
  societe_creee: "dateCreation",
  mandat_fiduciaire_nouveau: "depuis",
  assurance_souscrite: "debut",
  audit_securite_realise: "date",
  materiel_facture: "dateFacture",
  ticket_classe: "date",
};

/** Types qu'un collaborateur peut signaler : saisissables et produits par une de ses entités. */
export function typesSaisissablesPour(entites: readonly EntiteCode[]): TypeEvenement[] {
  return TYPES_SAISISSABLES.filter((t) => entites.includes(ENTITE_SOURCE_PAR_TYPE[t]));
}

const valeurTexte = (formData: FormData, nom: string): string =>
  String(formData.get(nom) ?? "").trim();

/** Lit les champs d'un type dans le formulaire et les valide selon son schéma. */
export function lireDonneesFormulaire(type: TypeEvenement, formData: FormData): ResultatValidation {
  const donnees: Record<string, unknown> = {};
  for (const champ of CHAMPS_SAISIE[type]) {
    const brut = valeurTexte(formData, champ.nom);
    if (brut === "") continue;
    donnees[champ.nom] =
      champ.type === "liste"
        ? brut
            .split(/[,;\n]/)
            .map((v) => v.trim())
            .filter(Boolean)
        : brut;
  }
  return validerDonnees(type, donnees);
}

/** « AAAA-MM-JJ » du champ de date du type, sinon le jour donné. */
export function dateSurvenue(
  type: TypeEvenement,
  donnees: Record<string, unknown>,
  defaut: Date,
): Date {
  const champ = CHAMP_DATE_PAR_TYPE[type];
  const valeur = champ ? donnees[champ] : undefined;
  if (typeof valeur === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valeur)) {
    return new Date(`${valeur}T00:00:00Z`);
  }
  return defaut;
}

export type ChampParametre = {
  nom: string;
  libelle: string;
  type: "nombre" | "liste" | "booleen" | "texte" | "priorite";
  unite?: string;
};

const TYPE_PAR_UNITE: Record<string, ChampParametre["type"]> = {
  CHF: "nombre",
  "%": "nombre",
  jours: "nombre",
  liste: "liste",
  "oui/non": "booleen",
  texte: "texte",
};

/** Champs du formulaire de paramètres d'une règle, dérivés de son schéma zod. */
export function champsParametres(code: CodeRegle): ChampParametre[] {
  const forme = SCHEMAS_PARAMETRES[code].shape as Record<string, unknown>;
  return Object.keys(forme).map((nomChamp) => {
    const description = DESCRIPTIONS_PARAMETRES[nomChamp];
    const unite = description?.unite;
    const type: ChampParametre["type"] =
      nomChamp === "priorite" ? "priorite" : (unite && TYPE_PAR_UNITE[unite]) || "texte";
    return {
      nom: nomChamp,
      libelle: description?.libelle ?? nomChamp,
      type,
      ...(unite && unite !== "liste" && unite !== "oui/non" && unite !== "texte" ? { unite } : {}),
    };
  });
}

/** Lit le formulaire de paramètres d'une règle (listes séparées par des virgules, cases à cocher). */
export function lireParametresFormulaire(code: CodeRegle, formData: FormData): ResultatParametres {
  const brut: Record<string, unknown> = {};
  for (const champ of champsParametres(code)) {
    const valeur = valeurTexte(formData, champ.nom);
    if (champ.type === "booleen") {
      brut[champ.nom] = valeur === "on" || valeur === "true" || valeur === "1";
    } else if (champ.type === "liste") {
      brut[champ.nom] = valeur
        .split(/[,;\n]/)
        .map((v) => v.trim())
        .filter(Boolean);
    } else if (valeur !== "") {
      brut[champ.nom] = valeur;
    }
  }
  return validerParametres(code, brut);
}

/** Valeur d'un paramètre telle qu'un formulaire ou une liste l'affiche. */
export function afficherParametre(valeur: unknown): string {
  if (Array.isArray(valeur)) return valeur.map(String).join(", ");
  if (typeof valeur === "boolean") return valeur ? "oui" : "non";
  if (valeur === null || valeur === undefined) return "";
  return String(valeur);
}

/** Résumé « seuilMontant 20000 CHF · priorite normale » pour une ligne de tableau. */
export function resumerParametres(code: string, parametres: unknown): string {
  if (!parametres || typeof parametres !== "object") return "";
  const descriptions = Object.hasOwn(SCHEMAS_PARAMETRES, code)
    ? champsParametres(code as CodeRegle)
    : [];
  return Object.entries(parametres as Record<string, unknown>)
    .map(([k, v]) => {
      const champ = descriptions.find((c) => c.nom === k);
      const unite = champ?.unite ? ` ${champ.unite}` : "";
      return `${champ?.libelle ?? k} : ${afficherParametre(v)}${unite}`;
    })
    .join(" · ");
}

/** Vérifie que chaque champ décrit existe dans le schéma du type (test unitaire). */
export function clesSchema(type: TypeEvenement): string[] {
  return Object.keys(SCHEMAS_DONNEES[type].shape as Record<string, unknown>);
}
