"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import {
  schemaNouveauConsentement,
  schemaRefus,
  schemaRevocation,
  schemaSignature,
} from "@/lib/consentements/regles";
import {
  creerConsentement,
  enregistrerRefus,
  enregistrerSignature,
  revoquerConsentement,
  type ResultatConsentement,
} from "@/lib/consentements/service";

/**
 * Server Actions des consentements : permission `consentement.gerer`,
 * validation zod, écriture sous RLS (journalisée par trigger), retour sur
 * l'onglet Consentements avec un message.
 */

function retour(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=consentements&${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

function conclure(clientId: string, resultat: ResultatConsentement, succes: string): never {
  if (!resultat.ok) {
    retour(clientId, "erreur", resultat.erreur);
  }
  retour(clientId, "message", succes);
}

export async function creerConsentementAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaNouveauConsentement.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "consentement.gerer",
    ({ utilisateur }) => creerConsentement(utilisateur, lu.data),
    `/clients/${clientId}?onglet=consentements`,
  );
  conclure(clientId, resultat, "Consentement créé : imprimez le PDF et faites-le signer.");
}

export async function signerConsentementAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaSignature.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "consentement.gerer",
    ({ utilisateur }) => enregistrerSignature(utilisateur, lu.data),
    `/clients/${clientId}?onglet=consentements`,
  );
  conclure(clientId, resultat, "Signature enregistrée.");
}

export async function refuserConsentementAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaRefus.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "consentement.gerer",
    ({ utilisateur }) => enregistrerRefus(utilisateur, lu.data),
    `/clients/${clientId}?onglet=consentements`,
  );
  conclure(clientId, resultat, "Refus enregistré.");
}

export async function revoquerConsentementAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaRevocation.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "consentement.gerer",
    ({ utilisateur }) => revoquerConsentement(utilisateur, lu.data),
    `/clients/${clientId}?onglet=consentements`,
  );
  conclure(clientId, resultat, "Révocation enregistrée.");
}
