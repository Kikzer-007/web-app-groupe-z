"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import {
  schemaEnteteOffre,
  schemaLigneOffre,
  schemaNouvelleOffre,
  schemaOffreSeule,
  schemaRelance,
  schemaStatutOffre,
  schemaSuppressionLigne,
} from "@/lib/offres/regles";
import {
  changerStatutOffre,
  creerOffre,
  enregistrerLigneOffre,
  modifierEnteteOffre,
  preparerMandat,
  reporterRelance,
  supprimerLigneOffre,
  supprimerOffre,
  type Resultat,
} from "@/lib/offres/service";
import { schemaRetour } from "@/lib/taches/regles";

/**
 * Offres (FMS lot 5, étape 5.4) : `offre.gerer`, validation zod, écriture
 * sous RLS, retour avec un message.
 */

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

const lireRetour = (formData: FormData) =>
  schemaRetour.catch("/offres").parse(formData.get("retour") ?? "/offres");

function terminer(retour: string, r: Resultat, apres?: (id: string) => string): never {
  if (!r.ok) retourVers(retour, "erreur", r.erreur);
  retourVers(apres ? apres(r.id) : retour, "message", r.message ?? "Enregistré.");
}

const lire = <T>(
  schema: {
    safeParse: (
      v: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  formData: FormData,
  retour: string,
): T => {
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) retourVers(retour, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  return lu.data;
};

export async function creerOffreAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaNouvelleOffre, formData, retour);
  const r = await avecAutorisation(
    "offre.gerer",
    ({ utilisateur }) => creerOffre(utilisateur, s),
    retour,
  );
  terminer(retour, r, (id) => `/offres/${id}`);
}

export async function modifierEnteteOffreAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaEnteteOffre, formData, retour);
  terminer(
    retour,
    await avecAutorisation(
      "offre.gerer",
      ({ utilisateur }) => modifierEnteteOffre(utilisateur, s),
      retour,
    ),
  );
}

export async function enregistrerLigneOffreAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaLigneOffre, formData, retour);
  terminer(
    retour,
    await avecAutorisation(
      "offre.gerer",
      ({ utilisateur }) => enregistrerLigneOffre(utilisateur, s),
      retour,
    ),
  );
}

export async function supprimerLigneOffreAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaSuppressionLigne, formData, retour);
  terminer(
    retour,
    await avecAutorisation(
      "offre.gerer",
      ({ utilisateur }) => supprimerLigneOffre(utilisateur, s.offreId, s.ligneId),
      retour,
    ),
  );
}

export async function changerStatutOffreAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaStatutOffre, formData, retour);
  terminer(
    retour,
    await avecAutorisation(
      "offre.gerer",
      ({ utilisateur }) => changerStatutOffre(utilisateur, s),
      retour,
    ),
  );
}

export async function reporterRelanceAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaRelance, formData, retour);
  terminer(
    retour,
    await avecAutorisation(
      "offre.gerer",
      ({ utilisateur }) => reporterRelance(utilisateur, s.offreId, s.relanceLe),
      retour,
    ),
  );
}

export async function supprimerOffreAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaOffreSeule, formData, retour);
  const r = await avecAutorisation(
    "offre.gerer",
    ({ utilisateur }) => supprimerOffre(utilisateur, s.offreId),
    retour,
  );
  terminer(retour, r, () => "/offres");
}

export async function preparerMandatAction(formData: FormData): Promise<void> {
  const retour = lireRetour(formData);
  const s = lire(schemaOffreSeule, formData, retour);
  const r = await avecAutorisation(
    "offre.gerer",
    ({ utilisateur }) => preparerMandat(utilisateur, s.offreId),
    retour,
  );
  terminer(retour, r, (id) => `/mandats/${id}`);
}
