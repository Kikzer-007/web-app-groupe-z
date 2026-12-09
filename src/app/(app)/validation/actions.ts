"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaCreationElement, schemaRetour, schemaTraitement } from "@/lib/validation/regles";
import { creerElementManuel, traiterElement } from "@/lib/validation/service";

/**
 * Server Actions de la file de validation : permission `validation.traiter`,
 * validation zod (type de l'élément puis données selon son schéma), écriture
 * sous RLS, retour sur la vue d'origine avec un message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

function champs(formData: FormData): Record<string, FormDataEntryValue> {
  return Object.fromEntries(formData);
}

export async function creerElementAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/validation");
  const lu = schemaCreationElement.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "validation.traiter",
    ({ utilisateur }) => creerElementManuel(utilisateur, lu.data, champs(formData)),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(
    `/validation?element=${resultat.id}`,
    "message",
    resultat.message ?? "Élément ajouté.",
  );
}

export async function traiterElementAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/validation");
  const lu = schemaTraitement.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "validation.traiter",
    ({ utilisateur }) => traiterElement(utilisateur, lu.data, champs(formData)),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", resultat.message ?? "Élément traité.");
}
