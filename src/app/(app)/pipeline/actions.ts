"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaChangementStatut, schemaOpportunite, schemaRetour } from "@/lib/opportunites/regles";
import { changerStatutOpportunite, creerOpportunite } from "@/lib/opportunites/service";

/**
 * Server Actions du pipeline : permission `opportunite.gerer`, validation zod,
 * écriture sous RLS, retour sur la page d'origine avec un message. Les mêmes
 * actions servent aux formulaires sans JavaScript et au glisser-déposer.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

export async function creerOpportuniteAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/pipeline");
  const lu = schemaOpportunite.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "opportunite.gerer",
    ({ utilisateur }) => creerOpportunite(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", resultat.message ?? "Opportunité créée.");
}

export async function changerStatutOpportuniteAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/pipeline");
  const lu = schemaChangementStatut.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "opportunite.gerer",
    ({ utilisateur }) => changerStatutOpportunite(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", resultat.message ?? "Opportunité mise à jour.");
}
