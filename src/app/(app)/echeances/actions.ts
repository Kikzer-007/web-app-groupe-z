"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaEcheance, schemaModificationEcheance, schemaRetour } from "@/lib/echeances/regles";
import { creerEcheance, modifierEcheance } from "@/lib/echeances/service";

/**
 * Server Actions des échéances : permission `echeance.gerer`, validation zod,
 * écriture sous RLS, retour sur la vue d'origine avec un message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

export async function creerEcheanceAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/echeances");
  const lu = schemaEcheance.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "echeance.gerer",
    ({ utilisateur }) => creerEcheance(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  const separateur = retour.includes("?") ? "&" : "?";
  retourVers(
    `${retour}${separateur}echeance=${resultat.id}`,
    "message",
    resultat.message ?? "Échéance créée.",
  );
}

export async function modifierEcheanceAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/echeances");
  const lu = schemaModificationEcheance.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "echeance.gerer",
    ({ utilisateur }) => modifierEcheance(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", resultat.message ?? "Échéance enregistrée.");
}
