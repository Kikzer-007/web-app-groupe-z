"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaEtape, schemaModele } from "@/lib/processus/regles";
import { enregistrerEtape, enregistrerModele, supprimerEtape } from "@/lib/processus/service";
import { z } from "zod";

/**
 * Server Actions des modèles de processus (FMS lot 2, étape 2.3) : permission
 * `processus.gerer`, validation zod, écriture sous RLS, retour avec message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  redirect(`${chemin}${chemin.includes("?") ? "&" : "?"}${cle}=${encodeURIComponent(texte)}`);
}
const premiere = (e: { issues: { message: string }[] }) =>
  e.issues[0]?.message ?? "Saisie invalide.";

export async function enregistrerModeleAction(formData: FormData): Promise<void> {
  const lu = schemaModele.safeParse(Object.fromEntries(formData));
  const base = "/administration/processus";
  const retour = lu.success && lu.data.modeleId ? `${base}/${lu.data.modeleId}` : base;
  if (!lu.success) {
    retourVers(retour, "erreur", premiere(lu.error));
  }
  const resultat = await avecAutorisation(
    "processus.gerer",
    ({ utilisateur }) => enregistrerModele(utilisateur, lu.data),
    base,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(
    `${base}/${resultat.id}`,
    "message",
    lu.data.modeleId ? "Modèle enregistré." : "Modèle créé.",
  );
}

export async function enregistrerEtapeAction(formData: FormData): Promise<void> {
  const brut = { ...Object.fromEntries(formData), dependDe: formData.getAll("dependDe") };
  const modeleId = z.uuid().catch("").parse(formData.get("modeleId"));
  const retour = `/administration/processus/${modeleId}`;
  const lu = schemaEtape.safeParse(brut);
  if (!lu.success) {
    retourVers(retour, "erreur", premiere(lu.error));
  }
  const resultat = await avecAutorisation(
    "processus.gerer",
    ({ utilisateur }) => enregistrerEtape(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", lu.data.etapeId ? "Étape enregistrée." : "Étape ajoutée.");
}

export async function supprimerEtapeAction(formData: FormData): Promise<void> {
  const etapeId = z.uuid().safeParse(formData.get("etapeId"));
  const modeleId = z.uuid().catch("").parse(formData.get("modeleId"));
  const retour = `/administration/processus/${modeleId}`;
  if (!etapeId.success) {
    retourVers(retour, "erreur", "Étape introuvable.");
  }
  const resultat = await avecAutorisation(
    "processus.gerer",
    ({ utilisateur }) => supprimerEtape(utilisateur, etapeId.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", "Étape supprimée.");
}
