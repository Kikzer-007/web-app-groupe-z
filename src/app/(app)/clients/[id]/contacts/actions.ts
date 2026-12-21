"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour, type DbTransaction } from "@/lib/db";
import {
  messageContact,
  schemaCreationContact,
  schemaLienContact,
  schemaLierContact,
  schemaModificationContact,
  schemaRoleLien,
} from "@/lib/contacts/regles";

/**
 * Contacts de la fiche client (FMS lot 1, étape 1.7). Permission
 * `contact.gerer`, une transaction par action ; la base vérifie que le client
 * est visible, qu'il n'a qu'un contact principal et efface le contact qui
 * n'est plus lié à personne. Chaque écriture est journalisée par trigger.
 */

function retour(clientId: string, cle: "message" | "erreur", texte: string): never {
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}?onglet=apercu&${cle}=${encodeURIComponent(texte)}`);
}

async function executer<T extends z.ZodType<{ clientId: string }>>(
  formData: FormData,
  schema: T,
  ecrire: (tx: DbTransaction, saisie: z.infer<T>, acteurId: string) => Promise<unknown>,
  succes: string,
): Promise<never> {
  const brut = Object.fromEntries(formData);
  const lu = schema.safeParse(brut);
  const clientId = typeof brut["clientId"] === "string" ? brut["clientId"] : "";
  if (!lu.success) {
    if (!/^[0-9a-f-]{36}$/.test(clientId)) {
      redirect("/clients");
    }
    retour(clientId, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  const erreur = await avecAutorisation(
    "contact.gerer",
    ({ contexte, utilisateur }) =>
      transactionPour(contexte, (tx) => ecrire(tx, saisie, utilisateur.id)).then(
        () => null,
        (e: unknown) => messageContact(e),
      ),
    `/clients/${saisie.clientId}`,
  );
  retour(saisie.clientId, erreur ? "erreur" : "message", erreur ?? succes);
}

/** Une écriture que RLS écarte ne lève rien : 0 ligne veut dire refus. */
function exigerUneLigne({ count }: { count: number }) {
  if (count === 0) {
    throw new Error("introuvable");
  }
}

/** Le principal est unique par client : l'ancien perd la marque. */
async function marquerPrincipal(tx: DbTransaction, clientId: string, lienId: string) {
  await tx.contactClient.updateMany({
    where: { clientId, principal: true, id: { not: lienId } },
    data: { principal: false },
  });
  exigerUneLigne(
    await tx.contactClient.updateMany({
      where: { id: lienId, clientId },
      data: { principal: true },
    }),
  );
}

export async function creerContactAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaCreationContact,
    async (tx, { clientId, role, principal, ...champs }, acteurId) => {
      const contact = await tx.contact.create({
        data: { ...champs, creeParId: acteurId },
        select: { id: true },
      });
      const lien = await tx.contactClient.create({
        data: { contactId: contact.id, clientId, role },
        select: { id: true },
      });
      if (principal) {
        await marquerPrincipal(tx, clientId, lien.id);
      }
    },
    "Contact ajouté.",
  );
}

export async function lierContactAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaLierContact,
    async (tx, { clientId, contactId, role, principal }) => {
      // Seul un contact visible (lié à un client que l'on voit) se lie.
      await tx.contact.findUniqueOrThrow({ where: { id: contactId }, select: { id: true } });
      const lien = await tx.contactClient.create({
        data: { contactId, clientId, role },
        select: { id: true },
      });
      if (principal) {
        await marquerPrincipal(tx, clientId, lien.id);
      }
    },
    "Contact lié.",
  );
}

export async function modifierContactAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaModificationContact,
    async (tx, { clientId, contactId, ...champs }) => {
      await tx.contactClient.findUniqueOrThrow({
        where: { contactId_clientId: { contactId, clientId } },
        select: { id: true },
      });
      exigerUneLigne(await tx.contact.updateMany({ where: { id: contactId }, data: champs }));
    },
    "Contact modifié.",
  );
}

/**
 * Modification depuis la fenêtre « Modifier » de la fiche (refonte UX) :
 * coordonnées du contact et rôle pour ce client, dans la même transaction.
 */
const schemaModificationFiche = schemaModificationContact.extend({
  lienId: schemaRoleLien.shape.lienId,
  role: schemaRoleLien.shape.role,
});

export async function modifierContactFicheAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaModificationFiche,
    async (tx, { clientId, contactId, lienId, role, ...champs }) => {
      exigerUneLigne(
        await tx.contactClient.updateMany({
          where: { id: lienId, clientId, contactId },
          data: { role },
        }),
      );
      exigerUneLigne(await tx.contact.updateMany({ where: { id: contactId }, data: champs }));
    },
    "Contact modifié.",
  );
}

export async function changerRoleContactAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaRoleLien,
    async (tx, { clientId, lienId, role }) =>
      exigerUneLigne(
        await tx.contactClient.updateMany({ where: { id: lienId, clientId }, data: { role } }),
      ),
    "Rôle du contact modifié.",
  );
}

export async function definirPrincipalAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaLienContact,
    (tx, { clientId, lienId }) => marquerPrincipal(tx, clientId, lienId),
    "Contact principal défini.",
  );
}

export async function retirerContactAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaLienContact,
    async (tx, { clientId, lienId }) =>
      exigerUneLigne(await tx.contactClient.deleteMany({ where: { id: lienId, clientId } })),
    "Contact retiré de la fiche.",
  );
}
