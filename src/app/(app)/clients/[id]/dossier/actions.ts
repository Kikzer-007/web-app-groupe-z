"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import {
  schemaAffiliation,
  schemaDonneesEntreprise,
  schemaPiece,
  schemaSuppressionAffiliation,
} from "@/lib/dossier/regles";
import {
  enregistrerAffiliation,
  enregistrerDonneesEntreprise,
  enregistrerPiece,
  supprimerAffiliation,
  type Resultat,
} from "@/lib/dossier/service";

/**
 * Server Actions du dossier permanent (onglet Fiduciaire de la fiche) :
 * permission `dossier.gerer`, entité fiduciaire vérifiée par le service et
 * par la base (RLS).
 */

const schemaClientId = z.uuid();

function retourVers(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=fiduciaire&${cle}=${encodeURIComponent(texte)}#dossier`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

async function executer<S extends z.ZodType>(
  formData: FormData,
  schema: S,
  action: (
    utilisateur: Parameters<typeof enregistrerPiece>[0],
    saisie: z.output<S>,
  ) => Promise<Resultat>,
): Promise<never> {
  const clientId = schemaClientId.parse(formData.get("clientId"));
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "dossier.gerer",
    ({ utilisateur }) => action(utilisateur, lu.data),
    `/clients/${clientId}`,
  );
  if (!resultat.ok) {
    retourVers(clientId, "erreur", resultat.erreur);
  }
  retourVers(clientId, "message", resultat.message);
}

export async function enregistrerDonneesEntrepriseAction(formData: FormData): Promise<void> {
  await executer(formData, schemaDonneesEntreprise, enregistrerDonneesEntreprise);
}

export async function enregistrerAffiliationAction(formData: FormData): Promise<void> {
  await executer(formData, schemaAffiliation, enregistrerAffiliation);
}

export async function supprimerAffiliationAction(formData: FormData): Promise<void> {
  await executer(formData, schemaSuppressionAffiliation, supprimerAffiliation);
}

export async function enregistrerPieceAction(formData: FormData): Promise<void> {
  await executer(formData, schemaPiece, enregistrerPiece);
}
