"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaEtapes, schemaReferentiel } from "@/lib/crm/regles";
import { enregistrerEtapes, enregistrerReferentiel } from "@/lib/crm/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Paramètres commerciaux (FMS lot 5, étape 5.4 ; plan § 5.5) :
 * `crm.parametrer`. La base le vérifie aussi (RLS, module ouvert) et journalise.
 */
const CHEMIN = "/administration/crm";

function retour(cle: "message" | "erreur", texte: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}`);
}

export async function enregistrerEtapesAction(formData: FormData): Promise<void> {
  const lu = schemaEtapes.safeParse(lireFormulaire(formData));
  if (!lu.success) retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const r = await avecAutorisation(
    "crm.parametrer",
    ({ utilisateur }) => enregistrerEtapes(utilisateur, lu.data),
    CHEMIN,
  );
  if (!r.ok) retour("erreur", r.erreur);
  retour("message", "Étapes enregistrées.");
}

async function referentiel(liste: "origine" | "motif", formData: FormData): Promise<never> {
  const lu = schemaReferentiel.safeParse(lireFormulaire(formData));
  if (!lu.success) retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const r = await avecAutorisation(
    "crm.parametrer",
    ({ utilisateur }) => enregistrerReferentiel(utilisateur, liste, lu.data),
    CHEMIN,
  );
  if (!r.ok) retour("erreur", r.erreur);
  retour("message", liste === "origine" ? "Origine enregistrée." : "Motif enregistré.");
}

export async function enregistrerOrigineAction(formData: FormData): Promise<void> {
  await referentiel("origine", formData);
}

export async function enregistrerMotifAction(formData: FormData): Promise<void> {
  await referentiel("motif", formData);
}
