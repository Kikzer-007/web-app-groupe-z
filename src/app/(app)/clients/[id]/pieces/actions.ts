"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { schemaDemandePiece, schemaTraitementDemande } from "@/lib/echeances/regles";
import { demanderPiece, traiterDemande } from "@/lib/echeances/service";

/** Server Actions de la collecte de pièces (onglet Pièces) : permission `piece.demander`. */

const schemaClientId = z.uuid();

function retourVers(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=pieces&${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

export async function demanderPieceAction(formData: FormData): Promise<void> {
  const clientId = schemaClientId.parse(formData.get("clientId"));
  const lu = schemaDemandePiece.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "piece.demander",
    ({ utilisateur }) => demanderPiece(utilisateur, lu.data),
    `/clients/${clientId}`,
  );
  if (!resultat.ok) {
    retourVers(clientId, "erreur", resultat.erreur);
  }
  retourVers(clientId, "message", resultat.message ?? "Pièce demandée.");
}

export async function traiterDemandeAction(formData: FormData): Promise<void> {
  const clientId = schemaClientId.parse(formData.get("clientId"));
  const lu = schemaTraitementDemande.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(clientId, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "piece.demander",
    ({ utilisateur }) => traiterDemande(utilisateur, lu.data),
    `/clients/${clientId}`,
  );
  if (!resultat.ok) {
    retourVers(clientId, "erreur", resultat.erreur);
  }
  retourVers(clientId, "message", resultat.message ?? "Demande mise à jour.");
}
