"use server";

import { redirect } from "next/navigation";
import type { TacheStatut } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { avecAutorisation } from "@/lib/authz";
import {
  schemaChangementStatut,
  schemaCommentaire,
  schemaDependance,
  schemaModificationCommentaire,
  schemaModificationTache,
  schemaRetour,
  schemaRetraitDependance,
  schemaSuppressionCommentaire,
  schemaTache,
} from "@/lib/taches/regles";
import { z } from "zod";
import {
  lireAnomalies,
  lireReponses,
  schemaControle,
  schemaControleRequis,
  schemaTraitementAnomalie,
} from "@/lib/qualite/regles";
import {
  changerControleRequis,
  demanderControle,
  enregistrerControle,
  traiterAnomalie,
} from "@/lib/qualite/service";
import {
  ajouterDependance,
  changerStatutTache,
  commenterTache,
  creerTache,
  modifierCommentaire,
  modifierTache,
  retirerDependance,
  type Resultat,
} from "@/lib/taches/service";

/**
 * Server Actions des tâches, partagées entre « Mes tâches » et l'onglet Tâches
 * d'une fiche : permission `tache.gerer`, validation zod, écriture sous RLS,
 * retour sur la page d'origine (`retour`, chemin relatif validé) avec un message.
 */

const schemaTacheSeule = z.object({ tacheId: z.uuid() });

function retourVers(chemin: string, cle: "message" | "erreur", texte: string): never {
  const separateur = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${separateur}${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

/** « Nom (Z-000123) » choisi dans la liste des clients : ne garde que le numéro. */
function numeroClientSaisi(saisie: FormDataEntryValue | null): string | undefined {
  if (typeof saisie !== "string") return undefined;
  const choisi = /\(\s*(z-?\d{1,6})\s*\)\s*$/i.exec(saisie);
  return choisi?.[1] ?? saisie;
}

/** Titre de la tâche, raccourci pour tenir dans un message de retour. */
function titreCourt(titre: string): string {
  const t = titre.trim();
  return t.length > 80 ? `${t.slice(0, 79)}…` : t;
}

/** Ce que devient la tâche, pour le message de retour d'un changement de statut. */
const DEVENIR: Readonly<Record<TacheStatut, string>> = {
  a_faire: "remise à faire",
  en_cours: "en cours",
  en_attente: "mise en attente",
  attente_client: "en attente du client",
  terminee: "terminée",
  annulee: "annulée",
};

/** « « Relevés bancaires » terminée. » ; sans titre : « Tâche terminée. » */
function messageStatut(titre: FormDataEntryValue | null, statut: TacheStatut): string {
  const t = typeof titre === "string" && titre.trim() ? titreCourt(titre) : null;
  return t ? `« ${t} » ${DEVENIR[statut]}.` : `Tâche ${DEVENIR[statut]}.`;
}

export async function creerTacheAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/taches");
  const lu = schemaTache.safeParse({
    ...Object.fromEntries(formData),
    clientNumero: numeroClientSaisi(formData.get("clientNumero")),
  });
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "tache.gerer",
    ({ utilisateur }) => creerTache(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", `« ${titreCourt(lu.data.titre)} » créée.`);
}

export async function changerStatutTacheAction(formData: FormData): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/taches");
  const lu = schemaChangementStatut.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "tache.gerer",
    ({ utilisateur }) => changerStatutTache(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", messageStatut(formData.get("titreTache"), lu.data.statut));
}

/**
 * Action de la fiche d'une tâche : lit la saisie, l'exécute sous `tache.gerer`
 * et revient avec un message (ou l'erreur).
 */
async function executer<T>(
  formData: FormData,
  schema: {
    safeParse: (
      v: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  operation: (utilisateur: UtilisateurConnecte, saisie: T) => Promise<Resultat>,
  message: string,
): Promise<void> {
  const retour = schemaRetour.parse(formData.get("retour") ?? "/taches");
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retourVers(retour, "erreur", premiereErreur(lu.error));
  }
  const resultat = await avecAutorisation(
    "tache.gerer",
    ({ utilisateur }) => operation(utilisateur, lu.data),
    retour,
  );
  if (!resultat.ok) {
    retourVers(retour, "erreur", resultat.erreur);
  }
  retourVers(retour, "message", message);
}

export async function modifierTacheAction(formData: FormData): Promise<void> {
  const titre = typeof formData.get("titre") === "string" ? String(formData.get("titre")) : "";
  await executer(
    formData,
    schemaModificationTache,
    modifierTache,
    titre.trim() ? `« ${titreCourt(titre)} » enregistrée.` : "Tâche enregistrée.",
  );
}

export async function ajouterDependanceAction(formData: FormData): Promise<void> {
  await executer(formData, schemaDependance, ajouterDependance, "Dépendance ajoutée.");
}

export async function retirerDependanceAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaRetraitDependance,
    (u, s) => retirerDependance(u, s.dependanceId),
    "Dépendance retirée.",
  );
}

export async function commenterTacheAction(formData: FormData): Promise<void> {
  await executer(formData, schemaCommentaire, commenterTache, "Commentaire ajouté.");
}

export async function modifierCommentaireAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaModificationCommentaire,
    (u, s) => modifierCommentaire(u, s.commentaireId, s.texte),
    "Commentaire modifié.",
  );
}

export async function supprimerCommentaireAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaSuppressionCommentaire,
    (u, s) => modifierCommentaire(u, s.commentaireId, null),
    "Commentaire effacé.",
  );
}

// --- Contrôle à quatre yeux (FMS lot 5, étape 5.0) ----------------------------------------

export async function enregistrerControleAction(formData: FormData): Promise<void> {
  const champs = Object.fromEntries(formData);
  const reponses = lireReponses(champs);
  const anomalies = lireAnomalies(champs);
  await executer(
    formData,
    schemaControle,
    (utilisateur, saisie) => enregistrerControle(utilisateur, { ...saisie, reponses, anomalies }),
    "Contrôle enregistré.",
  );
}

/** Anomalie corrigée ou acceptée (étape 5.1) ; droits vérifiés en base. */
export async function traiterAnomalieAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaTraitementAnomalie,
    traiterAnomalie,
    formData.get("statut") === "acceptee" ? "Anomalie acceptée." : "Anomalie corrigée.",
  );
}

export async function demanderControleAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaTacheSeule,
    (utilisateur, saisie) => demanderControle(utilisateur, saisie.tacheId),
    "Contrôle demandé.",
  );
}

export async function changerControleRequisAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaControleRequis,
    changerControleRequis,
    "Contrôle requis mis à jour.",
  );
}
