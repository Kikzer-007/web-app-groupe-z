"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { TYPES_EVENEMENT } from "@/lib/regles/evenements";
import { resumerBilan, signalerEvenement } from "@/lib/regles/service";

/** Signalement d'un événement depuis la fiche : permission `evenement.saisir`, écriture sous RLS, moteur. */
const schema = z.object({ clientId: z.uuid(), type: z.enum(TYPES_EVENEMENT) });

export async function signalerEvenementAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schema.safeParse({ clientId, type: formData.get("type") });
  if (!lu.success) {
    retour(clientId, "erreur", "Type d'événement inconnu.");
  }
  const { type } = lu.data;
  const resultat = await avecAutorisation(
    "evenement.saisir",
    ({ utilisateur }) => signalerEvenement(utilisateur, { clientId, type, formData }),
    `/clients/${clientId}?onglet=evenements`,
  );
  if (!resultat.ok) {
    redirect(
      `/clients/${clientId}?onglet=evenements&type=${type}&erreur=${encodeURIComponent(resultat.erreur)}`,
    );
  }
  retour(clientId, "message", resumerBilan(resultat.bilan));
}

function retour(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=evenements&${cle}=${encodeURIComponent(texte)}`);
}
