import { z } from "zod";
import type {
  OrigineElement,
  StatutElement,
  StatutOrdre,
  SystemeOrdre,
  TypeElementValidation,
} from "@/generated/prisma/enums";
import { formaterMontant } from "@/lib/format";
import type { ChampSaisie } from "@/lib/regles/saisie";

/**
 * File de validation et ordres externes (phase 3, étape 6) : règles pures.
 *
 * Un élément à valider porte des données typées (pièce comptable, adresse ou
 * débiteur Abacus, valeur de salaire) validées par un schéma zod par type ;
 * le même schéma lit la proposition d'une règle, la saisie manuelle et la
 * correction du valideur. Valider fige une charge utile dans un ordre externe
 * dont les transitions sont fermées. Aucun accès à la base ici : tout est
 * testé unitairement.
 */

export const TYPES_ELEMENT = [
  "piece_comptable",
  "adresse_abacus",
  "debiteur_abacus",
  "valeur_salaire",
] as const satisfies readonly TypeElementValidation[];

/** Types qu'un collaborateur saisit depuis l'écran de validation (les autres partent de la fiche). */
export const TYPES_SAISIE_MANUELLE = [
  "piece_comptable",
  "valeur_salaire",
] as const satisfies readonly TypeElementValidation[];

export const LIBELLES_TYPE_ELEMENT: Readonly<Record<TypeElementValidation, string>> = {
  piece_comptable: "Pièce comptable",
  adresse_abacus: "Adresse Abacus",
  debiteur_abacus: "Débiteur Abacus",
  valeur_salaire: "Valeur de salaire",
};

export const STATUTS_ELEMENT = [
  "a_traiter",
  "valide",
  "modifie",
  "rejete",
] as const satisfies readonly StatutElement[];

export const LIBELLES_STATUT_ELEMENT: Readonly<Record<StatutElement, string>> = {
  a_traiter: "À traiter",
  valide: "Validé",
  modifie: "Modifié puis validé",
  rejete: "Rejeté",
};

export const LIBELLES_ORIGINE_ELEMENT: Readonly<Record<OrigineElement, string>> = {
  regle: "Règle d'automatisation",
  manuelle: "Saisie manuelle",
};

export const STATUTS_ORDRE = [
  "en_attente",
  "pris_en_charge",
  "confirme",
  "echec",
] as const satisfies readonly StatutOrdre[];

export const LIBELLES_STATUT_ORDRE: Readonly<Record<StatutOrdre, string>> = {
  en_attente: "En attente",
  pris_en_charge: "Pris en charge",
  confirme: "Confirmé",
  echec: "Échec",
};

export const LIBELLES_SYSTEME_ORDRE: Readonly<Record<SystemeOrdre, string>> = {
  abacus: "Abacus",
  zammad: "Zammad",
};

/** Système maître qui reçoit chaque type d'élément. */
export const SYSTEME_PAR_TYPE: Readonly<Record<TypeElementValidation, SystemeOrdre>> = {
  piece_comptable: "abacus",
  adresse_abacus: "abacus",
  debiteur_abacus: "abacus",
  valeur_salaire: "abacus",
};

/** Transitions d'un ordre externe : Windmill le prend en charge, puis confirme ou échoue. */
export const TRANSITIONS_ORDRE: Readonly<Record<StatutOrdre, readonly StatutOrdre[]>> = {
  en_attente: ["pris_en_charge", "confirme", "echec"],
  pris_en_charge: ["confirme", "echec"],
  confirme: [],
  echec: [],
};

export function transitionOrdreAutorisee(de: StatutOrdre, vers: StatutOrdre): boolean {
  return TRANSITIONS_ORDRE[de].includes(vers);
}

// ---------------------------------------------------------------------------
// Schémas des données par type.
// ---------------------------------------------------------------------------

/** Chaîne vide (champ de formulaire non rempli) → absente. */
const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
/** Texte facultatif : vide → `null`. */
const texte = (max: number) =>
  z.preprocess(vide, z.string().trim().max(max).nullable().default(null));
const texteRequis = (max: number, message: string) =>
  z.preprocess(vide, z.string({ error: message }).trim().min(1, message).max(max));
const dateIso = z.preprocess(
  vide,
  z
    .string({ error: "Date attendue (AAAA-MM-JJ)" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue (AAAA-MM-JJ)")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Date invalide"),
);
const montant = (message: string) =>
  z.preprocess(
    (v) => {
      if (typeof v !== "string") return v;
      const propre = vide(v.replace(/'/g, "").replace(",", "."));
      return typeof propre === "string" ? Number(propre) : propre;
    },
    z
      .number({ error: message })
      .positive(message)
      .max(1_000_000_000, "Montant trop élevé")
      .refine((v) => Math.round(v * 100) === v * 100, "Deux décimales au plus"),
  );
const compte = (libelle: string) =>
  z.preprocess(
    vide,
    z
      .string({ error: `${libelle} : numéro de compte attendu` })
      .trim()
      .regex(/^\d{3,8}$/, `${libelle} : numéro de compte attendu (3 à 8 chiffres)`),
  );

export const CODES_TVA = ["exonere", "normal", "reduit", "hebergement", "hors_champ"] as const;
export const LIBELLES_CODE_TVA: Readonly<Record<(typeof CODES_TVA)[number], string>> = {
  exonere: "Exonéré",
  normal: "Taux normal",
  reduit: "Taux réduit",
  hebergement: "Taux hébergement",
  hors_champ: "Hors champ",
};

export const LANGUES_ABACUS = ["fr", "de", "it", "en"] as const;

export const SCHEMAS_DONNEES_ELEMENT = {
  piece_comptable: z.object({
    date: dateIso,
    libelle: texteRequis(200, "Libellé obligatoire"),
    compteDebit: compte("Compte débit"),
    compteCredit: compte("Compte crédit"),
    montant: montant("Montant positif attendu"),
    codeTva: z.preprocess(vide, z.enum(CODES_TVA, { error: "Code TVA inconnu" })),
    reference: texte(80),
  }),
  adresse_abacus: z.object({
    nom: texteRequis(200, "Nom obligatoire"),
    rue: texte(200),
    numero: texte(20),
    complement: texte(200),
    npa: z.preprocess(
      vide,
      z
        .string()
        .trim()
        .regex(/^\d{4}$/, "NPA à quatre chiffres attendu")
        .nullable()
        .default(null),
    ),
    localite: texte(120),
    pays: z.preprocess(
      vide,
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "Code pays à deux lettres attendu")
        .default("CH"),
    ),
    email: z.preprocess(vide, z.email("Adresse e-mail invalide").nullable().default(null)),
    telephone: texte(40),
    langue: z.preprocess(vide, z.enum(LANGUES_ABACUS).default("fr")),
  }),
  debiteur_abacus: z.object({
    nom: texteRequis(200, "Nom obligatoire"),
    numeroAdresse: texteRequis(40, "Numéro d'adresse Abacus obligatoire"),
    conditionsPaiement: z.preprocess(
      vide,
      z.coerce.number({ error: "Délai de paiement en jours attendu" }).int().min(0).max(365),
    ),
    devise: z.preprocess(
      vide,
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, "Code devise à trois lettres attendu")
        .default("CHF"),
    ),
  }),
  valeur_salaire: z.object({
    matricule: texteRequis(40, "Matricule obligatoire"),
    genreSalaire: texteRequis(40, "Genre de salaire obligatoire"),
    montant: montant("Montant positif attendu"),
    periode: z.preprocess(
      vide,
      z
        .string({ error: "Période attendue (AAAA-MM)" })
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Période attendue (AAAA-MM)"),
    ),
  }),
} as const satisfies Record<TypeElementValidation, z.ZodType>;

export type DonneesElement = {
  [T in TypeElementValidation]: z.output<(typeof SCHEMAS_DONNEES_ELEMENT)[T]>;
};
export type DonneesPiece = DonneesElement["piece_comptable"];

export type ResultatDonnees<T extends TypeElementValidation = TypeElementValidation> =
  | { ok: true; donnees: DonneesElement[T] }
  | { ok: false; erreurs: Record<string, string>; message: string };

function erreursParChemin(issues: z.core.$ZodIssue[]): Record<string, string> {
  const erreurs: Record<string, string> = {};
  for (const issue of issues) {
    const chemin = issue.path.map(String).join(".") || "_";
    erreurs[chemin] ??= issue.message;
  }
  return erreurs;
}

/** Valide des données (proposition d'une règle, saisie ou correction) selon le type. */
export function validerDonneesElement<T extends TypeElementValidation>(
  type: T,
  donnees: unknown,
): ResultatDonnees<T> {
  const lu = SCHEMAS_DONNEES_ELEMENT[type].safeParse(donnees);
  if (lu.success) {
    return { ok: true, donnees: lu.data as DonneesElement[T] };
  }
  const erreurs = erreursParChemin(lu.error.issues);
  return { ok: false, erreurs, message: Object.values(erreurs)[0] ?? "Saisie invalide." };
}

/** Lit les champs d'un formulaire (préfixés `donnees.`) puis les valide. */
export function lireDonneesFormulaire<T extends TypeElementValidation>(
  type: T,
  champs: Record<string, FormDataEntryValue>,
): ResultatDonnees<T> {
  const source: Record<string, unknown> = {};
  for (const champ of CHAMPS_ELEMENT[type]) {
    const valeur = champs[`donnees.${champ.nom}`];
    source[champ.nom] = typeof valeur === "string" ? valeur : undefined;
  }
  return validerDonneesElement(type, source);
}

// ---------------------------------------------------------------------------
// Description des champs pour les formulaires sans JavaScript.
// ---------------------------------------------------------------------------

export const CHAMPS_ELEMENT: Readonly<Record<TypeElementValidation, readonly ChampSaisie[]>> = {
  piece_comptable: [
    { nom: "date", libelle: "Date de la pièce", type: "date", requis: true },
    { nom: "libelle", libelle: "Libellé", type: "texte", requis: true },
    { nom: "compteDebit", libelle: "Compte débit", type: "texte", requis: true },
    { nom: "compteCredit", libelle: "Compte crédit", type: "texte", requis: true },
    { nom: "montant", libelle: "Montant (CHF)", type: "montant", requis: true },
    { nom: "codeTva", libelle: "Code TVA", type: "liste", requis: true },
    { nom: "reference", libelle: "Référence", type: "texte", aide: "N° de police ou de facture." },
  ],
  adresse_abacus: [
    { nom: "nom", libelle: "Nom", type: "texte", requis: true },
    { nom: "rue", libelle: "Rue", type: "texte" },
    { nom: "numero", libelle: "N°", type: "texte" },
    { nom: "complement", libelle: "Complément", type: "texte" },
    { nom: "npa", libelle: "NPA", type: "texte" },
    { nom: "localite", libelle: "Localité", type: "texte" },
    { nom: "pays", libelle: "Pays (code)", type: "texte" },
    { nom: "email", libelle: "E-mail", type: "texte" },
    { nom: "telephone", libelle: "Téléphone", type: "texte" },
    { nom: "langue", libelle: "Langue", type: "liste" },
  ],
  debiteur_abacus: [
    { nom: "nom", libelle: "Nom", type: "texte", requis: true },
    { nom: "numeroAdresse", libelle: "N° d'adresse Abacus", type: "texte", requis: true },
    {
      nom: "conditionsPaiement",
      libelle: "Délai de paiement (jours)",
      type: "nombre",
      requis: true,
    },
    { nom: "devise", libelle: "Devise", type: "texte" },
  ],
  valeur_salaire: [
    { nom: "matricule", libelle: "Matricule", type: "texte", requis: true },
    { nom: "genreSalaire", libelle: "Genre de salaire", type: "texte", requis: true },
    { nom: "montant", libelle: "Montant (CHF)", type: "montant", requis: true },
    { nom: "periode", libelle: "Période (AAAA-MM)", type: "texte", requis: true },
  ],
};

/** Valeurs des listes déroulantes des champs de type `liste`. */
export const OPTIONS_CHAMP: Readonly<
  Record<string, readonly { valeur: string; libelle: string }[]>
> = {
  codeTva: CODES_TVA.map((c) => ({ valeur: c, libelle: LIBELLES_CODE_TVA[c] })),
  langue: LANGUES_ABACUS.map((l) => ({ valeur: l, libelle: l.toUpperCase() })),
};

// ---------------------------------------------------------------------------
// Résumé, différences, charge utile.
// ---------------------------------------------------------------------------

const chaine = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

/** Une ligne de résumé pour la liste de la file. */
export function resumeElement(type: TypeElementValidation, donnees: unknown): string {
  const d = (donnees ?? {}) as Record<string, unknown>;
  switch (type) {
    case "piece_comptable":
      return `${chaine(d["libelle"])} · ${formaterMontant(Number(d["montant"]) || 0, { devise: true })} · ${chaine(d["compteDebit"])} / ${chaine(d["compteCredit"])}`;
    case "adresse_abacus":
      return [chaine(d["nom"]), [chaine(d["npa"]), chaine(d["localite"])].join(" ").trim()]
        .filter(Boolean)
        .join(", ");
    case "debiteur_abacus":
      return `${chaine(d["nom"])} · adresse n° ${chaine(d["numeroAdresse"])}`;
    case "valeur_salaire":
      return `${chaine(d["matricule"])} · ${chaine(d["genreSalaire"])} · ${formaterMontant(Number(d["montant"]) || 0, { devise: true })} · ${chaine(d["periode"])}`;
  }
}

export type Difference = { champ: string; avant: string; apres: string };

/** Champs dont la valeur corrigée diffère de la proposition (diff conservé avec l'élément). */
export function differences(avant: unknown, apres: unknown): Difference[] {
  const a = (avant ?? {}) as Record<string, unknown>;
  const b = (apres ?? {}) as Record<string, unknown>;
  const champs = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return champs
    .filter((c) => chaine(a[c]) !== chaine(b[c]))
    .map((c) => ({ champ: c, avant: chaine(a[c]), apres: chaine(b[c]) }));
}

export type ClientCharge = {
  id: string;
  numeroGroupe: string;
  nom: string;
  identifiantAbacus: string | null;
};

export type ChargeUtile = {
  version: 1;
  systeme: SystemeOrdre;
  type: TypeElementValidation;
  client: ClientCharge;
  donnees: Record<string, unknown>;
  element: { id: string; origine: OrigineElement };
};

/** Charge utile figée dans l'ordre : ce que le script Windmill écrira, ni plus ni moins. */
export function chargeUtile(
  element: { id: string; type: TypeElementValidation; origine: OrigineElement },
  client: ClientCharge,
  donnees: Record<string, unknown>,
): ChargeUtile {
  return {
    version: 1,
    systeme: SYSTEME_PAR_TYPE[element.type],
    type: element.type,
    client,
    donnees: structuredClone(donnees),
    element: { id: element.id, origine: element.origine },
  };
}

/** Message d'Abacus (ou de Windmill) porté par un ordre en échec. */
export function messageEchec(reponse: unknown): string | null {
  if (reponse && typeof reponse === "object" && "message" in reponse) {
    const m = (reponse as { message?: unknown }).message;
    return typeof m === "string" && m.trim() ? m : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Données proposées depuis la fiche (adresse et débiteur Abacus).
// ---------------------------------------------------------------------------

export type FichePourAbacus = {
  nom: string;
  adresseRue: string | null;
  adresseNumero: string | null;
  adresseComplement: string | null;
  npa: string | null;
  localite: string | null;
  pays: string;
  email: string | null;
  telephone: string | null;
  langue: string;
};

export function adresseDepuisFiche(fiche: FichePourAbacus): DonneesElement["adresse_abacus"] {
  const langue = (LANGUES_ABACUS as readonly string[]).includes(fiche.langue) ? fiche.langue : "fr";
  return {
    nom: fiche.nom,
    rue: fiche.adresseRue,
    numero: fiche.adresseNumero,
    complement: fiche.adresseComplement,
    npa: fiche.npa,
    localite: fiche.localite,
    pays: fiche.pays,
    email: fiche.email,
    telephone: fiche.telephone,
    langue: langue as (typeof LANGUES_ABACUS)[number],
  };
}

export function debiteurDepuisFiche(
  fiche: Pick<FichePourAbacus, "nom">,
  numeroAdresse: string,
): DonneesElement["debiteur_abacus"] {
  return { nom: fiche.nom, numeroAdresse, conditionsPaiement: 30, devise: "CHF" };
}

// ---------------------------------------------------------------------------
// Saisies des écrans et de l'API.
// ---------------------------------------------------------------------------

export const schemaRetour = z
  .string()
  .regex(/^\/(?!\/)[^\s]*$/, "Chemin relatif attendu")
  .max(500)
  .catch("/validation");

export const schemaCreationElement = z.object({
  clientNumero: z
    .string()
    .trim()
    .regex(/^(z-?)?\d{1,6}$/i, "Indiquez le numéro groupe du client (ex. Z-000123)")
    .transform((v) => `Z-${v.replace(/^z-?/i, "").padStart(6, "0")}`),
  type: z.enum(TYPES_SAISIE_MANUELLE, { error: "Type d'élément inconnu" }),
});

export const ACTIONS_TRAITEMENT = ["valider", "modifier", "rejeter"] as const;

export const schemaTraitement = z
  .object({
    elementId: z.uuid("Élément inconnu"),
    action: z.enum(ACTIONS_TRAITEMENT, { error: "Action inconnue" }),
    motif: z.preprocess(vide, z.string().trim().max(500).optional()),
  })
  .refine((s) => s.action !== "rejeter" || Boolean(s.motif), {
    message: "Indiquez le motif du rejet",
    path: ["motif"],
  });

export type SaisieTraitement = z.output<typeof schemaTraitement>;

export const schemaFiltresFile = z.object({
  statut: z.enum(STATUTS_ELEMENT).catch("a_traiter"),
  type: z.enum(TYPES_ELEMENT).optional().catch(undefined),
  origine: z.enum(["regle", "manuelle"]).optional().catch(undefined),
  element: z.uuid().optional().catch(undefined),
  nouveau: z.enum(TYPES_SAISIE_MANUELLE).optional().catch(undefined),
});

export type FiltresFile = z.output<typeof schemaFiltresFile>;

export const schemaFiltresOrdres = z.object({
  statut: z.enum(STATUTS_ORDRE).optional().catch(undefined),
  systeme: z.enum(["abacus", "zammad"]).optional().catch(undefined),
  limite: z.coerce.number().int().min(1).max(500).catch(100),
});

export type FiltresOrdres = z.output<typeof schemaFiltresOrdres>;

/** Corps de `PATCH /api/integration/ordres/[id]` : le retour du script Windmill. */
export const schemaMiseAJourOrdre = z.discriminatedUnion("statut", [
  z.object({
    statut: z.literal("pris_en_charge"),
    windmillJobId: z.string().trim().min(1).max(120).optional(),
  }),
  z.object({
    statut: z.literal("confirme"),
    /** Identifiant créé dans le système maître (n° de pièce, d'adresse, de débiteur). */
    identifiant: z.string().trim().min(1).max(120),
    windmillJobId: z.string().trim().min(1).max(120).optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    statut: z.literal("echec"),
    message: z.string().trim().min(1).max(2000),
    windmillJobId: z.string().trim().min(1).max(120).optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
]);

export type MiseAJourOrdre = z.output<typeof schemaMiseAJourOrdre>;

export type ResultatLectureMaj =
  | { ok: true; maj: MiseAJourOrdre }
  | { ok: false; erreur: string; details?: Record<string, string> };

export function lireMiseAJourOrdre(corps: unknown): ResultatLectureMaj {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) {
    return { ok: false, erreur: "corps_invalide" };
  }
  const lu = schemaMiseAJourOrdre.safeParse(corps);
  if (!lu.success) {
    return { ok: false, erreur: "corps_invalide", details: erreursParChemin(lu.error.issues) };
  }
  return { ok: true, maj: lu.data };
}

/** Âge d'un élément en jours entiers. */
export function ageEnJours(createdAt: Date, maintenant: Date): number {
  return Math.max(0, Math.floor((maintenant.getTime() - createdAt.getTime()) / 86_400_000));
}
