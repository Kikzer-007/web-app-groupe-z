"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaDepot, schemaSuppression, TAILLE_MAX_MO } from "@/lib/documents/regles";
import { deposerDocument, supprimerDocument } from "@/lib/documents/service";

/**
 * Server Actions des documents : `document.ecrire` pour le dépôt,
 * `document.supprimer` pour la suppression logique. Validation zod des champs,
 * fichier lu en mémoire (25 Mo au plus, limite aussi posée dans next.config),
 * écriture sous RLS, retour sur l'onglet Documents avec un message.
 */

function retour(clientId: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=documents&${cle}=${encodeURIComponent(texte)}`);
}

export async function deposerDocumentAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const fichier = formData.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) {
    retour(clientId, "erreur", "Choisissez un fichier.");
  }
  if (fichier.size > TAILLE_MAX_MO * 1024 * 1024) {
    retour(clientId, "erreur", `Le fichier dépasse ${TAILLE_MAX_MO} Mo.`);
  }
  const champs = Object.fromEntries([...formData.entries()].filter(([c]) => c !== "fichier"));
  const lu = schemaDepot.safeParse(champs);
  if (!lu.success) {
    retour(clientId, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const resultat = await avecAutorisation(
    "document.ecrire",
    ({ utilisateur }) => deposerDocument(utilisateur, saisie, { nom: fichier.name, octets }),
    `/clients/${clientId}?onglet=documents`,
  );
  if (!resultat.ok) {
    retour(clientId, "erreur", resultat.erreur);
  }
  retour(clientId, "message", "Document déposé.");
}

export async function supprimerDocumentAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaSuppression.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "erreur", "Saisie invalide.");
  }
  const saisie = lu.data;
  const resultat = await avecAutorisation(
    "document.supprimer",
    ({ utilisateur }) => supprimerDocument(utilisateur, saisie),
    `/clients/${clientId}?onglet=documents`,
  );
  if (!resultat.ok) {
    retour(clientId, "erreur", resultat.erreur);
  }
  retour(clientId, "message", "Document supprimé.");
}
