"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  MESSAGES_REFUS,
  peutAttribuer,
  schemaCompte,
  schemaPermissionIndividuelle,
  verifierChangementCompte,
  verifierPermissionIndividuelle,
} from "@/lib/administration/regles";
import { envoyerInvitation } from "@/lib/auth/invitation";
import { avecAutorisation } from "@/lib/authz";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour } from "@/lib/db";

/**
 * Server Actions de la fiche collaborateur. Chaque action : permission
 * `utilisateur.gerer`, validation zod, règles métier, écriture (journalisée
 * par les triggers d'audit), puis retour sur la fiche avec un message.
 */

function retour(utilisateurId: string, cle: "message" | "erreur", texte: string): never {
  revalidatePath("/administration/utilisateurs");
  redirect(
    `/administration/utilisateurs/${encodeURIComponent(utilisateurId)}?${cle}=${encodeURIComponent(texte)}`,
  );
}

const schemaFormulaireCompte = z.object({
  utilisateurId: z.string().min(1),
  actif: z.string().optional(),
});

export async function modifierCompte(formData: FormData): Promise<void> {
  const brut = schemaFormulaireCompte.safeParse(Object.fromEntries(formData));
  if (!brut.success) {
    redirect("/administration/utilisateurs");
  }
  const lu = schemaCompte.safeParse({
    utilisateurId: brut.data.utilisateurId,
    roles: [...new Set(formData.getAll("roles").map(String))],
    actif: brut.data.actif === "on",
  });
  if (!lu.success) {
    retour(brut.data.utilisateurId, "erreur", "Rôle inconnu.");
  }
  const changement = lu.data;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ contexte, utilisateur }) => {
      const erreur = await transactionPour(contexte, async (tx) => {
        const roles = await tx.role.findMany({
          where: { code: { in: changement.roles } },
          select: { id: true, ...SELECTION_DROITS.roles.select.role.select },
        });
        if (roles.length !== changement.roles.length) {
          return "Rôle inconnu.";
        }
        const cible = await tx.utilisateur.findUnique({
          where: { id: changement.utilisateurId },
          select: { superAdmin: true },
        });
        const refusCible = peutAttribuer(utilisateur, cible, { type: "role" });
        if (refusCible) {
          return MESSAGES_REFUS[refusCible];
        }
        // Ses propres droits après le changement : il ne peut pas se retirer l'administration.
        let permissionsApres: readonly string[] = [];
        if (changement.utilisateurId === utilisateur.id) {
          const fiche = await tx.utilisateur.findUniqueOrThrow({
            where: { id: utilisateur.id },
            select: SELECTION_DROITS,
          });
          permissionsApres = droitsDeFiche({
            ...fiche,
            actif: changement.actif,
            roles: roles.map((role) => ({ role })),
          }).permissions;
        }
        const refus = verifierChangementCompte(utilisateur.id, changement, permissionsApres);
        if (refus) {
          return MESSAGES_REFUS[refus];
        }
        const resultat = await tx.utilisateur.updateMany({
          where: { id: changement.utilisateurId },
          data: { actif: changement.actif },
        });
        if (resultat.count === 0) {
          return "Collaborateur introuvable.";
        }
        if (!changement.actif) {
          // Désactivé : ses sessions ouvertes sont fermées (les droits sont de
          // toute façon relus à chaque requête).
          await tx.authSession.deleteMany({ where: { userId: changement.utilisateurId } });
        }
        const ids = roles.map((r) => r.id);
        // Rôles retirés, puis rôles ajoutés : chaque ligne est journalisée par trigger.
        await tx.utilisateurRole.deleteMany({
          where: { utilisateurId: changement.utilisateurId, roleId: { notIn: ids } },
        });
        await tx.utilisateurRole.createMany({
          data: ids.map((roleId) => ({
            utilisateurId: changement.utilisateurId,
            roleId,
            attribueParId: utilisateur.id,
          })),
          skipDuplicates: true,
        });
        return null;
      });
      if (erreur) {
        retour(changement.utilisateurId, "erreur", erreur);
      }
    },
    `/administration/utilisateurs/${changement.utilisateurId}`,
  );
  retour(changement.utilisateurId, "message", "Compte mis à jour.");
}

export async function accorderPermission(formData: FormData): Promise<void> {
  const utilisateurId = String(formData.get("utilisateurId") ?? "");
  const lu = schemaPermissionIndividuelle.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour(
      utilisateurId,
      "erreur",
      lu.error.issues.map((i) => i.message).join(" ") || "Saisie invalide.",
    );
  }
  const saisie = lu.data;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      const cible = await db.utilisateur.findUnique({
        where: { id: saisie.utilisateurId },
        select: {
          superAdmin: true,
          roles: {
            select: { role: { select: { permissions: { select: { permission: true } } } } },
          },
        },
      });
      if (!cible) {
        retour(saisie.utilisateurId, "erreur", "Collaborateur introuvable.");
      }
      const refus =
        peutAttribuer(utilisateur, cible, { type: "octroi", permission: saisie.permission }) ??
        verifierPermissionIndividuelle(
          cible.roles.flatMap(({ role }) => role.permissions.map((p) => p.permission)),
          saisie.permission,
        );
      if (refus) {
        retour(saisie.utilisateurId, "erreur", MESSAGES_REFUS[refus]);
      }
      await db.permissionUtilisateur.upsert({
        where: {
          utilisateurId_permission: {
            utilisateurId: saisie.utilisateurId,
            permission: saisie.permission,
          },
        },
        create: {
          utilisateurId: saisie.utilisateurId,
          permission: saisie.permission,
          effet: "octroi",
          motif: saisie.motif,
          accordeeParId: utilisateur.id,
        },
        update: { effet: "octroi", motif: saisie.motif, accordeeParId: utilisateur.id },
      });
    },
    `/administration/utilisateurs/${saisie.utilisateurId}`,
  );
  retour(saisie.utilisateurId, "message", "Permission accordée.");
}

const schemaRetrait = z.object({ utilisateurId: z.string().min(1), id: z.string().min(1) });

export async function retirerPermission(formData: FormData): Promise<void> {
  const lu = schemaRetrait.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect("/administration/utilisateurs");
  }
  const { utilisateurId, id } = lu.data;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      const ligne = await db.permissionUtilisateur.findFirst({
        where: { id, utilisateurId },
        select: { permission: true, effet: true, utilisateur: { select: { superAdmin: true } } },
      });
      if (!ligne) {
        return;
      }
      const refus = peutAttribuer(
        utilisateur,
        ligne.utilisateur,
        ligne.effet === "restriction"
          ? { type: "lever_restriction", permission: ligne.permission }
          : { type: "role" },
      );
      if (refus) {
        retour(utilisateurId, "erreur", MESSAGES_REFUS[refus]);
      }
      await db.permissionUtilisateur.deleteMany({ where: { id, utilisateurId } });
    },
    `/administration/utilisateurs/${utilisateurId}`,
  );
  retour(utilisateurId, "message", "Permission retirée.");
}

const schemaInvitation = z.object({
  utilisateurId: z.string().min(1),
  reinitialiser: z.string().optional(),
});

/**
 * Compte local (étape 0.8) : envoie l'invitation, ou réinitialise l'accès
 * (mot de passe, double authentification et sessions retirés, nouvelle
 * invitation). Permission `utilisateur.gerer` (GU-4 : l'administrateur seul).
 */
export async function inviterCompteLocal(formData: FormData): Promise<void> {
  const lu = schemaInvitation.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect("/administration/utilisateurs");
  }
  const { utilisateurId } = lu.data;
  const reinitialiser = lu.data.reinitialiser === "1";
  let resultat: Awaited<ReturnType<typeof envoyerInvitation>> = {
    ok: false,
    erreur: "L'envoi a échoué.",
  };
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ contexte }) => {
      resultat = await envoyerInvitation(contexte, utilisateurId, { reinitialiser }).catch(() => ({
        ok: false as const,
        erreur: "L'envoi a échoué.",
      }));
    },
    `/administration/utilisateurs/${utilisateurId}`,
  );
  const r = resultat as Awaited<ReturnType<typeof envoyerInvitation>>;
  if (!r.ok) {
    retour(utilisateurId, "erreur", r.erreur);
  }
  retour(
    utilisateurId,
    "message",
    reinitialiser
      ? "Accès réinitialisé : sessions fermées, nouvelle invitation envoyée (72 heures)."
      : "Invitation envoyée (valable 72 heures).",
  );
}
