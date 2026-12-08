"use server";

import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { modifierClient } from "@/lib/clients/ouverture";
import { schemaIdentifiant, schemaLien, schemaSuppression } from "@/lib/clients/schema-fiche";
import {
  erreursParChamp,
  lireFormulaireOuverture,
  schemaModification,
} from "@/lib/clients/schema-ouverture";
import type { EtatOuverture } from "../nouveau/actions";

/**
 * Server Actions de la fiche client : liens, identifiants externes,
 * modification. Permission `client.ecrire`, validation zod, écriture sous
 * RLS (journalisée par trigger), retour sur la fiche avec un message.
 */

function retour(clientId: string, onglet: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/clients/${clientId}?onglet=${onglet}&${cle}=${encodeURIComponent(texte)}`);
}

function premiereErreur(erreur: { issues: { message: string }[] }): string {
  return erreur.issues[0]?.message ?? "Saisie invalide.";
}

export async function ajouterLienAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaLien.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "apercu", "erreur", premiereErreur(lu.error));
  }
  const saisie = lu.data;
  await avecAutorisation(
    "client.ecrire",
    async ({ db }) => {
      const cible = await db.client.findUnique({
        where: { numeroGroupe: saisie.cible },
        select: { id: true, statut: true },
      });
      if (!cible || cible.statut === "efface") {
        retour(
          clientId,
          "apercu",
          "erreur",
          `Aucun client visible sous le numéro ${saisie.cible}.`,
        );
      }
      if (cible.id === saisie.clientId) {
        retour(clientId, "apercu", "erreur", "Un client ne peut pas être lié à lui-même.");
      }
      const existant = await db.clientLien.findFirst({
        where: {
          OR: [
            { clientSourceId: saisie.clientId, clientCibleId: cible.id, type: saisie.type },
            { clientSourceId: cible.id, clientCibleId: saisie.clientId, type: saisie.type },
          ],
        },
        select: { id: true },
      });
      if (existant) {
        retour(clientId, "apercu", "erreur", "Ce lien existe déjà.");
      }
      await db.clientLien.create({
        data: {
          clientSourceId: saisie.clientId,
          clientCibleId: cible.id,
          type: saisie.type,
          libelle: saisie.libelle,
        },
      });
    },
    `/clients/${clientId}`,
  );
  retour(clientId, "apercu", "message", "Lien ajouté.");
}

export async function supprimerLienAction(formData: FormData): Promise<void> {
  const lu = schemaSuppression.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect("/clients");
  }
  const { clientId, id } = lu.data;
  await avecAutorisation(
    "client.ecrire",
    async ({ db }) => {
      await db.clientLien.deleteMany({
        where: { id, OR: [{ clientSourceId: clientId }, { clientCibleId: clientId }] },
      });
    },
    `/clients/${clientId}`,
  );
  retour(clientId, "apercu", "message", "Lien supprimé.");
}

export async function ajouterIdentifiantAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaIdentifiant.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(clientId, "apercu", "erreur", premiereErreur(lu.error));
  }
  const saisie = lu.data;
  await avecAutorisation(
    "client.ecrire",
    async ({ db }) => {
      const entite = saisie.entite
        ? await db.entite.findUnique({ where: { code: saisie.entite }, select: { id: true } })
        : null;
      const pris = await db.identifiantExterne.findUnique({
        where: {
          systeme_identifiant: { systeme: saisie.systeme, identifiant: saisie.identifiant },
        },
        select: { clientId: true },
      });
      if (pris) {
        retour(
          clientId,
          "apercu",
          "erreur",
          pris.clientId === saisie.clientId
            ? "Cet identifiant est déjà enregistré sur cette fiche."
            : "Cet identifiant est déjà attribué à un autre client.",
        );
      }
      await db.identifiantExterne.create({
        data: {
          clientId: saisie.clientId,
          systeme: saisie.systeme,
          identifiant: saisie.identifiant,
          entiteId: entite?.id ?? null,
          source: "saisie",
        },
      });
    },
    `/clients/${clientId}`,
  );
  retour(clientId, "apercu", "message", "Identifiant ajouté.");
}

export async function supprimerIdentifiantAction(formData: FormData): Promise<void> {
  const lu = schemaSuppression.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect("/clients");
  }
  const { clientId, id } = lu.data;
  await avecAutorisation(
    "client.ecrire",
    async ({ db }) => {
      const resultat = await db.identifiantExterne.deleteMany({
        where: { id, clientId, source: "saisie" },
      });
      if (resultat.count === 0) {
        retour(clientId, "apercu", "erreur", "Un identifiant synchronisé ne se supprime pas ici.");
      }
    },
    `/clients/${clientId}`,
  );
  retour(clientId, "apercu", "message", "Identifiant supprimé.");
}

export async function modifierClientAction(
  _precedent: EtatOuverture,
  formData: FormData,
): Promise<EtatOuverture> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaModification.safeParse(lireFormulaireOuverture(formData));
  if (!lu.success) {
    return { erreurs: erreursParChamp(lu.error), message: "Corrigez les champs signalés." };
  }
  const resultat = await avecAutorisation(
    "client.ecrire",
    ({ utilisateur }) => modifierClient(utilisateur, clientId, lu.data),
    `/clients/${clientId}/modifier`,
  );
  if (!resultat.ok) {
    return { message: resultat.erreur, doublons: resultat.doublons };
  }
  redirect(
    `/clients/${clientId}?onglet=apercu&message=${encodeURIComponent("Fiche mise à jour.")}`,
  );
}
