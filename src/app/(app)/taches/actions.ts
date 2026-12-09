"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaChangementStatut, schemaRetour, schemaTache } from "@/lib/taches/regles";
import { changerStatutTache, creerTache } from "@/lib/taches/service";

/**
 * Server Actions des tâches, partagées entre « Mes tâches » et l'onglet Tâches
 * d'une fiche : permission `tache.gerer`, validation zod, écriture sous RLS,
 * retour sur la page d'origine (`retour`, chemin relatif validé) avec un message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

export async function creerTacheAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/taches");
  const lu = schemaTache.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "tache.gerer",
    ({ utilisateur }) => creerTache(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", "Tâche créée.");
}

export async function changerStatutTacheAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/taches");
  const lu = schemaChangementStatut.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "tache.gerer",
    ({ utilisateur }) => changerStatutTache(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", "Tâche mise à jour.");
}
