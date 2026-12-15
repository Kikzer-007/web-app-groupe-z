import { z } from "zod";
import { RoleContact } from "@/generated/prisma/enums";

/**
 * Contacts des clients (FMS lot 1, étape 1.7 ; docs/plans/fms-lot-1.md § 4.4).
 * Un contact est une personne non cliente, partageable entre clients (L1-6),
 * visible de quiconque voit l'un de ses clients.
 */

export const ROLES_CONTACT = Object.values(RoleContact) as [RoleContact, ...RoleContact[]];

export const LIBELLES_ROLE_CONTACT: Readonly<Record<RoleContact, string>> = {
  comptabilite: "Comptabilité",
  salaires: "Salaires",
  sinistres: "Sinistres",
  direction: "Direction",
  autre: "Autre",
};

export const LANGUES_CONTACT = ["fr", "de", "it", "en"] as const;
export const LIBELLES_LANGUE: Readonly<Record<(typeof LANGUES_CONTACT)[number], string>> = {
  fr: "Français",
  de: "Allemand",
  it: "Italien",
  en: "Anglais",
};

const texte = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const telephone = z
  .string()
  .trim()
  .max(30, "Numéro trop long.")
  .refine((v) => v === "" || /^\+?[0-9 ().\/-]{6,}$/.test(v), "Numéro de téléphone invalide.")
  .transform((v) => (v === "" ? null : v))
  .optional()
  .transform((v) => v ?? null);

/** Champs du contact (création et modification). */
export const schemaChampsContact = z.object({
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(100, "Nom trop long."),
  prenom: texte(100),
  fonction: texte(100),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Adresse e-mail invalide.")
    .transform((v) => (v === "" ? null : v))
    .optional()
    .transform((v) => v ?? null),
  telephone,
  mobile: telephone,
  langue: z.enum(LANGUES_CONTACT).catch("fr"),
  remarque: texte(500),
});

const lien = {
  clientId: z.uuid(),
  role: z.enum(ROLES_CONTACT, "Rôle inconnu."),
  principal: z
    .literal("on")
    .optional()
    .transform((v) => v === "on"),
};

export const schemaCreationContact = schemaChampsContact.extend(lien);
export const schemaLierContact = z.object({ ...lien, contactId: z.uuid() });
export const schemaModificationContact = schemaChampsContact.extend({
  clientId: z.uuid(),
  contactId: z.uuid(),
});
export const schemaLienContact = z.object({ clientId: z.uuid(), lienId: z.uuid() });
export const schemaRoleLien = schemaLienContact.extend({
  role: z.enum(ROLES_CONTACT, "Rôle inconnu."),
});

/** « Prénom Nom », ou le nom seul. */
export function nomContact(c: { prenom: string | null; nom: string }): string {
  return c.prenom ? `${c.prenom} ${c.nom}` : c.nom;
}

/** Message affiché après un refus de la base. */
export function messageContact(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/contact_client_un_principal/.test(texte)) {
    return "Ce client a déjà un contact principal.";
  }
  if (/contact_client_contact_id_client_id_key|P2002/.test(texte)) {
    return "Ce contact est déjà lié à ce client.";
  }
  if (/contact_email_forme/.test(texte)) {
    return "Adresse e-mail invalide.";
  }
  if (/row-level security|42501|P2025|introuvable|No record was found|not found/i.test(texte)) {
    return "Contact introuvable ou modification refusée.";
  }
  return "L'enregistrement a échoué. Réessayez ; si le problème persiste, signalez-le au support.";
}
