"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { lireFormulaire } from "@/lib/referentiels/schemas";
import { schemaCategorie } from "@/lib/demandes/regles";
import { enregistrerCategorie } from "@/lib/demandes/service";

/**
 * Catégories de demandes (FMS lot 5, étape 5.2) : `demande.parametrer`. La
 * base le vérifie aussi (RLS, entité, module ouvert) et journalise.
 */
const CHEMIN = "/administration/categories-demande";

function retour(cle: "message" | "erreur", texte: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}`);
}

export async function enregistrerCategorieAction(formData: FormData): Promise<void> {
  const lu = schemaCategorie.safeParse(lireFormulaire(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const r = await avecAutorisation(
    "demande.parametrer",
    ({ utilisateur }) => enregistrerCategorie(utilisateur, lu.data),
    CHEMIN,
  );
  if (!r.ok) {
    retour("erreur", r.erreur);
  }
  retour("message", "Catégorie enregistrée.");
}
