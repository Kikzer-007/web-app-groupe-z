"use server";

import { redirect } from "next/navigation";
import { schemaAcces, schemaSuppressionAcces } from "@/lib/acces/regles";
import { enregistrerAcces, supprimerAcces } from "@/lib/acces/service";
import { avecAutorisation } from "@/lib/authz";

/** Server Actions des accès du groupe : permission `acces.interne`, sans client. */

function retour(cle: "message" | "erreur", texte: string): never {
  redirect(`/acces?${cle}=${encodeURIComponent(texte)}`);
}

export async function enregistrerAccesGroupeAction(formData: FormData): Promise<void> {
  const lu = schemaAcces.safeParse({ ...Object.fromEntries(formData), clientId: undefined });
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const resultat = await avecAutorisation(
    "acces.interne",
    ({ utilisateur }) => enregistrerAcces(utilisateur, lu.data),
    "/acces",
  );
  if (!resultat.ok) {
    retour("erreur", resultat.erreur);
  }
  retour("message", resultat.message);
}

export async function supprimerAccesGroupeAction(formData: FormData): Promise<void> {
  const lu = schemaSuppressionAcces.safeParse({
    ...Object.fromEntries(formData),
    clientId: undefined,
  });
  if (!lu.success) {
    retour("erreur", "Saisie invalide.");
  }
  const resultat = await avecAutorisation(
    "acces.interne",
    ({ utilisateur }) => supprimerAcces(utilisateur, lu.data),
    "/acces",
  );
  if (!resultat.ok) {
    retour("erreur", resultat.erreur);
  }
  retour("message", resultat.message);
}
