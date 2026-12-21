import { z } from "zod";
import type { FormeJuridique } from "@/generated/prisma/enums";
import { CODES_CANTONS } from "@/lib/referentiels/cantons";
import { ideValide, normaliserIde } from "./ide";
import { nomAffichage, normaliserEmail, normaliserTelephone } from "./normaliser";
import { LIBELLES_FORME_JURIDIQUE, SERVICES_PAR_ENTITE, servicesValides } from "./referentiels";

/**
 * Saisie de l'écran « Ouverture d'un client ». Schéma zod partagé entre le
 * formulaire (messages) et la Server Action (validation serveur, seule source
 * de vérité). Fonctions pures, testées dans tests/unit/ouverture.test.ts.
 */

const ENTITES = ["courtage", "fiduciaire", "informatique"] as const;

const texteCourt = (max: number) => z.string().trim().max(max);
const optionnel = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    schema.optional(),
  );

const dateIso = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ")
  .refine((d) => {
    const t = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
  }, "Date invalide")
  .refine((d) => d <= new Date().toISOString().slice(0, 10), "La date ne peut pas être future");

const communs = {
  email: optionnel(
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email("Adresse e-mail invalide"))
      .pipe(z.string().max(254)),
  ),
  telephone: optionnel(
    texteCourt(30)
      .transform(normaliserTelephone)
      .pipe(z.string().regex(/^\+?\d{6,15}$/, "Numéro de téléphone invalide")),
  ),
  adresseRue: optionnel(texteCourt(120)),
  adresseNumero: optionnel(texteCourt(10)),
  adresseComplement: optionnel(texteCourt(120)),
  npa: optionnel(texteCourt(10).pipe(z.string().regex(/^[0-9A-Za-z -]{3,10}$/, "NPA invalide"))),
  localite: optionnel(texteCourt(80)),
  canton: optionnel(z.enum(CODES_CANTONS, "Canton inconnu")),
  pays: texteCourt(2)
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Code pays à deux lettres")
    .default("CH"),
  langue: z.enum(["fr", "de", "it", "en"]).default("fr"),
  remarques: optionnel(texteCourt(2000)),
  entites: z
    .array(
      z.object({
        entite: z.enum(ENTITES),
        services: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
      }),
    )
    .min(1, "Choisissez au moins une entité")
    .max(3)
    .refine(
      (liste) => new Set(liste.map((e) => e.entite)).size === liste.length,
      "Entité en double",
    )
    .refine(
      (liste) => liste.every((e) => servicesValides(e.entite, e.services)),
      "Service inconnu pour cette entité",
    ),
  consentement: z.literal(true, "Le consentement au traitement des données doit être recueilli"),
  motifDoublon: optionnel(texteCourt(500)),
  /** Conversion d'un prospect (FMS lot 5, étape 5.3). */
  prospectId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
};

const personne = z.object({
  type: z.literal("personne"),
  prenom: texteCourt(80).min(1, "Prénom obligatoire"),
  nomFamille: texteCourt(80).min(1, "Nom obligatoire"),
  dateNaissance: optionnel(dateIso),
  sexe: optionnel(z.enum(["femme", "homme", "autre"])),
  ...communs,
});

const societe = z.object({
  type: z.literal("societe"),
  raisonSociale: texteCourt(160).min(2, "Raison sociale obligatoire"),
  ide: optionnel(
    texteCourt(20).refine(ideValide, "IDE invalide (format CHE-123.456.789, chiffre de contrôle)"),
  ).transform((v) => (v ? (normaliserIde(v) ?? undefined) : undefined)),
  formeJuridique: optionnel(
    z.enum(Object.keys(LIBELLES_FORME_JURIDIQUE) as [FormeJuridique, ...FormeJuridique[]]),
  ),
  ...communs,
});

export const schemaOuverture = z.discriminatedUnion("type", [personne, societe]);
export type SaisieOuverture = z.infer<typeof schemaOuverture>;

/** Modification de l'identité et des coordonnées : sans services ni consentement. */
export const schemaModification = z.discriminatedUnion("type", [
  personne.omit({ entites: true, consentement: true, prospectId: true }),
  societe.omit({ entites: true, consentement: true, prospectId: true }),
]);
export type SaisieModification = z.infer<typeof schemaModification>;
export type ErreursOuverture = Partial<Record<string, string>>;

/** Lit le formulaire HTML (FormData) vers l'objet attendu par `schemaOuverture`. */
export function lireFormulaireOuverture(formData: FormData): unknown {
  const champ = (nom: string) => {
    const v = formData.get(nom);
    return typeof v === "string" ? v : undefined;
  };
  const entites = ENTITES.filter((e) => formData.getAll("entites").includes(e)).map((entite) => ({
    entite,
    services: formData
      .getAll(`services.${entite}`)
      .filter((s): s is string => typeof s === "string"),
  }));
  return {
    type: champ("type"),
    prenom: champ("prenom"),
    nomFamille: champ("nomFamille"),
    dateNaissance: champ("dateNaissance"),
    sexe: champ("sexe"),
    raisonSociale: champ("raisonSociale"),
    ide: champ("ide"),
    formeJuridique: champ("formeJuridique"),
    email: champ("email"),
    telephone: champ("telephone"),
    adresseRue: champ("adresseRue"),
    adresseNumero: champ("adresseNumero"),
    adresseComplement: champ("adresseComplement"),
    npa: champ("npa"),
    localite: champ("localite"),
    canton: champ("canton"),
    pays: champ("pays") || "CH",
    langue: champ("langue") || "fr",
    remarques: champ("remarques"),
    entites,
    consentement: champ("consentement") === "on",
    motifDoublon: champ("motifDoublon"),
    prospectId: champ("prospectId"),
  };
}

/** Transforme les erreurs zod en messages par champ (premier message de chaque chemin). */
export function erreursParChamp(erreur: z.ZodError): ErreursOuverture {
  const resultat: ErreursOuverture = {};
  for (const issue of erreur.issues) {
    const chemin = issue.path.map(String).join(".") || "formulaire";
    const cle = chemin.startsWith("entites") ? "entites" : chemin;
    resultat[cle] ??= issue.message;
  }
  return resultat;
}

/** Valeurs à écrire dans `client` à partir de la saisie validée. */
export function champsClient(saisie: SaisieModification) {
  const base = {
    type: saisie.type,
    nom: nomAffichage(saisie),
    email: saisie.email ? normaliserEmail(saisie.email) : null,
    telephone: saisie.telephone ?? null,
    adresseRue: saisie.adresseRue ?? null,
    adresseNumero: saisie.adresseNumero ?? null,
    adresseComplement: saisie.adresseComplement ?? null,
    npa: saisie.npa ?? null,
    localite: saisie.localite ?? null,
    canton: saisie.canton ?? null,
    pays: saisie.pays,
    langue: saisie.langue,
    remarques: saisie.remarques ?? null,
  };
  if (saisie.type === "personne") {
    return {
      ...base,
      prenom: saisie.prenom,
      nomFamille: saisie.nomFamille,
      dateNaissance: saisie.dateNaissance ? new Date(`${saisie.dateNaissance}T00:00:00Z`) : null,
      sexe: saisie.sexe ?? null,
    };
  }
  return {
    ...base,
    raisonSociale: saisie.raisonSociale,
    ide: saisie.ide ?? null,
    formeJuridique: saisie.formeJuridique ?? null,
  };
}

export { SERVICES_PAR_ENTITE };
