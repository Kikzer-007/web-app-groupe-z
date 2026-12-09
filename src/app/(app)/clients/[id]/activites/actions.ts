"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaActivite } from "@/lib/taches/regles";
import { creerActivite } from "@/lib/taches/service";

/** Ajout d'une activité sur la fiche : permission `activite.gerer`, écriture sous RLS. */
export async function ajouterActiviteAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaActivite.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  const resultat = await avecAutorisation(
    "activite.gerer",
    ({ utilisateur }) => creerActivite(utilisateur, saisie),
    `/clients/${clientId}?onglet=historique`,
  );
  if (!resultat.ok) {
    retour(clientId, "erreur", resultat.erreur);
  }
  retour(clientId, "message", "Activité ajoutée.");
}

function retour(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=historique&${cle}=${encodeURIComponent(texte)}`);
}
