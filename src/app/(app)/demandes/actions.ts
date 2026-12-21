"use server";

import { redirect } from "next/navigation";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { avecAutorisation } from "@/lib/authz";
import {
  schemaDemandeSeule,
  schemaModificationDemande,
  schemaNouvelleDemande,
} from "@/lib/demandes/regles";
import {
  creerDemande,
  creerTacheDemande,
  modifierDemande,
  type Resultat,
} from "@/lib/demandes/service";
import { schemaRetour } from "@/lib/taches/regles";

/**
 * Demandes clients (FMS lot 5, étape 5.2) : `demande.saisir`, validation zod,
 * écriture sous RLS, retour sur la page d'origine (liste, fiche client,
 * fiche mandat, fiche de la demande) avec un message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

async function executer<T>(
  formData: FormData,
  schema: {
    safeParse: (
      v: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  operation: (utilisateur: UtilisateurConnecte, saisie: T) => Promise<Resultat>,
  message: string,
  apres?: (id: string) => string,
): Promise<void> {
  const retour = schemaRetour.catch("/demandes").parse(formData.get("retour") ?? "/demandes");
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const r = await avecAutorisation(
    "demande.saisir",
    ({ utilisateur }) => operation(utilisateur, lu.data),
    retour,
  );
  if (!r.ok) {
    retourVers(retour, "erreur", r.erreur);
  }
  retourVers(apres ? apres(r.id) : retour, "message", message);
}

export async function creerDemandeAction(formData: FormData): Promise<void> {
  await executer(formData, schemaNouvelleDemande, creerDemande, "Demande enregistrée.");
}

export async function modifierDemandeAction(formData: FormData): Promise<void> {
  await executer(formData, schemaModificationDemande, modifierDemande, "Demande enregistrée.");
}

/** « Créer la tâche » : ouvre la tâche créée. */
export async function creerTacheDemandeAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaDemandeSeule,
    (u, s) => creerTacheDemande(u, s.demandeId),
    "Tâche créée et liée à la demande.",
    (id) => `/taches/${id}`,
  );
}
