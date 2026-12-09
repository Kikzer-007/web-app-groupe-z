"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { proposerDepuisFiche } from "@/lib/validation/service";

/**
 * « Créer dans Abacus » depuis la fiche : propose une adresse ou un débiteur
 * à la file de validation (permission `validation.traiter`). Les données
 * viennent de la fiche, jamais du formulaire.
 */

const schema = z.object({
  clientId: z.uuid(),
  type: z.enum(["adresse_abacus", "debiteur_abacus"]),
});

function retour(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=apercu&${cle}=${encodeURIComponent(texte)}`);
}

export async function proposerAbacusAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", "Saisie invalide.");
  }
  const resultat = await avecAutorisation(
    "validation.traiter",
    ({ utilisateur }) => proposerDepuisFiche(utilisateur, lu.data.clientId, lu.data.type),
    `/clients/${clientId}`,
  );
  if (!resultat.ok) {
    retour(clientId, "erreur", resultat.erreur);
  }
  retour(clientId, "message", resultat.message ?? "Proposition ajoutée à la file de validation.");
}
