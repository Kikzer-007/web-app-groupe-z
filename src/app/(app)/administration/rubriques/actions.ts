"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaRubrique } from "@/lib/dossier/regles";
import { enregistrerRubrique } from "@/lib/dossier/service";

/**
 * Server Action de la liste des pièces permanentes : permission
 * `rubrique.gerer` (direction, administrateur), écriture sous RLS,
 * journalisée par trigger.
 */
function retour(cle: "message" | "erreur", texte: string): never {
  redirect(`/administration/rubriques?${cle}=${encodeURIComponent(texte)}`);
}

export async function enregistrerRubriqueAction(formData: FormData): Promise<void> {
  const lu = schemaRubrique.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const resultat = await avecAutorisation(
    "rubrique.gerer",
    ({ utilisateur }) => enregistrerRubrique(utilisateur, lu.data),
    "/administration/rubriques",
  );
  if (!resultat.ok) {
    retour("erreur", resultat.erreur);
  }
  retour("message", resultat.message);
}
