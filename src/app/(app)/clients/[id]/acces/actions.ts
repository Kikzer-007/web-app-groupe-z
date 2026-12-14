"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { schemaAcces, schemaSuppressionAcces } from "@/lib/acces/regles";
import { enregistrerAcces, supprimerAcces, type Resultat } from "@/lib/acces/service";
import { avecAutorisation, type UtilisateurConnecte } from "@/lib/authz";

/**
 * Server Actions des accès d'un client (onglet Accès de la fiche). Le droit
 * d'écrire (responsable du mandat ou `acces.gerer`) est vérifié par le
 * service puis par la base (RLS).
 */

const schemaClientId = z.uuid();

function retourVers(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=acces&${cle}=${encodeURIComponent(texte)}`);
}

async function executer<S extends z.ZodType>(
  formData: FormData,
  schema: S,
  action: (utilisateur: UtilisateurConnecte, saisie: z.output<S>) => Promise<Resultat>,
): Promise<never> {
  const clientId = schemaClientId.parse(formData.get("clientId"));
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(clientId, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const resultat = await avecAutorisation(
    "client.lire",
    ({ utilisateur }) => action(utilisateur, lu.data),
    `/clients/${clientId}`,
  );
  if (!resultat.ok) {
    retourVers(clientId, "erreur", resultat.erreur);
  }
  retourVers(clientId, "message", resultat.message);
}

export async function enregistrerAccesClientAction(formData: FormData): Promise<void> {
  await executer(formData, schemaAcces, enregistrerAcces);
}

export async function supprimerAccesClientAction(formData: FormData): Promise<void> {
  await executer(formData, schemaSuppressionAcces, supprimerAcces);
}
