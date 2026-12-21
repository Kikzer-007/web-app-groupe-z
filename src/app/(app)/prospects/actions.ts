"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import {
  schemaOpportuniteProspect,
  schemaProspect,
  schemaProspectSeul,
  schemaSansSuite,
} from "@/lib/prospects/regles";
import {
  changerSuiteProspect,
  creerOpportuniteProspect,
  enregistrerProspect,
  type Resultat,
} from "@/lib/prospects/service";
import { schemaRetour } from "@/lib/taches/regles";

/**
 * Prospects (FMS lot 5, étape 5.3) : `prospect.gerer`, validation zod,
 * écriture sous RLS, retour avec un message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

const lireRetour = (formData: FormData) =>
  schemaRetour.catch("/prospects").parse(formData.get("retour") ?? "/prospects");

async function terminer(
  retour: string,
  r: Resultat,
  message: string,
  apres?: (id: string) => string,
): Promise<never> {
  if (!r.ok) retourVers(retour, "erreur", r.erreur);
  retourVers(apres ? apres(r.id) : retour, "message", message);
}

export async function enregistrerProspectAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const lu = schemaProspect.safeParse(Object.fromEntries(formData));
  if (!lu.success) retourVers(retour, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const r = await avecAutorisation(
    "prospect.gerer",
    ({ utilisateur }) => enregistrerProspect(utilisateur, lu.data),
    retour,
  );
  await terminer(
    retour,
    r,
    lu.data.prospectId ? "Prospect enregistré." : "Prospect créé.",
    lu.data.prospectId ? undefined : (id) => `/prospects/${id}`,
  );
}

export async function classerSansSuiteAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const lu = schemaSansSuite.safeParse(Object.fromEntries(formData));
  if (!lu.success) retourVers(retour, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const r = await avecAutorisation(
    "prospect.gerer",
    ({ utilisateur }) => changerSuiteProspect(utilisateur, lu.data.prospectId, lu.data.motif),
    retour,
  );
  await terminer(retour, r, "Prospect classé sans suite.");
}

export async function reprendreContactAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const lu = schemaProspectSeul.safeParse(Object.fromEntries(formData));
  if (!lu.success) retourVers(retour, "erreur", "Saisie invalide.");
  const r = await avecAutorisation(
    "prospect.gerer",
    ({ utilisateur }) => changerSuiteProspect(utilisateur, lu.data.prospectId, null),
    retour,
  );
  await terminer(retour, r, "Contact repris.");
}

export async function creerOpportuniteProspectAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const lu = schemaOpportuniteProspect.safeParse(Object.fromEntries(formData));
  if (!lu.success) retourVers(retour, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const r = await avecAutorisation(
    "prospect.gerer",
    ({ utilisateur }) => creerOpportuniteProspect(utilisateur, lu.data),
    retour,
  );
  await terminer(retour, r, "Opportunité créée.");
}
