"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { lireFormulaire } from "@/lib/referentiels/schemas";
import { schemaCause } from "@/lib/qualite/regles";
import { enregistrerCause } from "@/lib/qualite/service";

/**
 * Causes d'anomalie (FMS lot 5, étape 5.1) : `qualite.parametrer`. La base le
 * vérifie aussi (RLS, module ouvert) et journalise chaque changement.
 */
const CHEMIN = "/administration/causes-anomalie";

function retour(cle: "message" | "erreur", texte: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}`);
}

export async function enregistrerCauseAction(formData: FormData): Promise<void> {
  const lu = schemaCause.safeParse(lireFormulaire(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const r = await avecAutorisation(
    "qualite.parametrer",
    ({ utilisateur }) => enregistrerCause(utilisateur, lu.data),
    CHEMIN,
  );
  if (!r.ok) {
    retour("erreur", r.erreur);
  }
  retour("message", "Cause enregistrée.");
}
