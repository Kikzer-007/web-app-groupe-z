"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaSaisieDoublons, type CandidatDoublon } from "@/lib/clients/doublons";
import { ouvrirClient, rechercherDoublons } from "@/lib/clients/ouverture";
import {
  erreursParChamp,
  lireFormulaireOuverture,
  schemaOuverture,
  type ErreursOuverture,
} from "@/lib/clients/schema-ouverture";

export type EtatOuverture = {
  erreurs?: ErreursOuverture;
  message?: string;
  doublons?: CandidatDoublon[];
};

/** Création du client : validation zod côté serveur, règles, transaction, puis fiche. */
export async function ouvrirClientAction(
  _precedent: EtatOuverture,
  formData: FormData,
): Promise<EtatOuverture> {
  const lu = schemaOuverture.safeParse(lireFormulaireOuverture(formData));
  if (!lu.success) {
    return { erreurs: erreursParChamp(lu.error), message: "Corrigez les champs signalés." };
  }
  const resultat = await avecAutorisation(
    "client.ecrire",
    ({ utilisateur }) => ouvrirClient(utilisateur, lu.data),
    "/clients/nouveau",
  );
  if (!resultat.ok) {
    return { message: resultat.erreur, doublons: resultat.doublons };
  }
  redirect(`/clients/${resultat.id}?ouvert=1`);
}

/** Contrôle des doublons pendant la saisie (appelé avec un délai depuis le formulaire). */
export async function verifierDoublonsAction(saisie: unknown): Promise<CandidatDoublon[]> {
  const lu = schemaSaisieDoublons.safeParse(saisie);
  if (!lu.success) {
    return [];
  }
  return avecAutorisation(
    "client.lire",
    ({ contexte }) => rechercherDoublons(contexte, lu.data),
    "/clients/nouveau",
  );
}
