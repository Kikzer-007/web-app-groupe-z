"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { perimetreAdmis, PERIMETRES_ADMIS } from "@/lib/administration/acces";
import { avecAutorisation } from "@/lib/authz";
import { CATALOGUE_PERMISSIONS, type CodeModule } from "@/lib/authz/catalogue";
import { ENTITES, estPermission } from "@/lib/authz/permissions";
import { transactionPour } from "@/lib/db";
import type { Perimetre } from "@/generated/prisma/enums";

/**
 * Rôles (FMS lot 0, étape 0.5, écran 3) : création, duplication, modification,
 * activation. Permission `role.gerer`, réservée au statut de super-
 * administrateur ; la base le vérifie aussi (RLS `role_*_ecriture`).
 */

function retour(chemin: string, cle: "message" | "erreur", texte: string): never {
  revalidatePath("/administration/roles");
  revalidatePath("/administration/acces");
  redirect(`${chemin}?${cle}=${encodeURIComponent(texte)}`);
}

const code = z
  .string()
  .trim()
  .regex(/^[a-z][a-z_]{1,39}$/, "Code : lettres minuscules et « _ », 2 à 40 caractères.");
const libelle = z.string().trim().min(2, "Libellé trop court.").max(80, "Libellé trop long.");
const description = z
  .string()
  .trim()
  .max(500, "Description trop longue.")
  .optional()
  .transform((d) => (d ? d : null));

function messageBase(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/Unique constraint|P2002/i.test(texte)) {
    return "Ce code de rôle existe déjà.";
  }
  if (/row-level security|42501/i.test(texte)) {
    return "Réservé au super-administrateur.";
  }
  return "L'enregistrement a échoué.";
}

const schemaCreation = z.object({ code, libelle, description, modele: z.string().optional() });

/** Crée un rôle vide, ou la copie d'un rôle existant (`modele`). */
export async function creerRole(formData: FormData): Promise<void> {
  const lu = schemaCreation.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour("/administration/roles", "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  let erreur: string | null = null;
  await avecAutorisation(
    "role.gerer",
    async ({ contexte }) => {
      erreur = await transactionPour(contexte, async (tx) => {
        const modele = saisie.modele
          ? await tx.role.findUnique({
              where: { code: saisie.modele },
              select: {
                permissions: { select: { permission: true } },
                entites: { select: { entiteId: true } },
                perimetres: { select: { module: true, perimetre: true } },
              },
            })
          : null;
        if (saisie.modele && !modele) {
          return "Rôle modèle introuvable.";
        }
        await tx.role.create({
          data: {
            code: saisie.code,
            libelle: saisie.libelle,
            description: saisie.description,
            ...(modele
              ? {
                  permissions: { create: modele.permissions },
                  entites: { create: modele.entites },
                  perimetres: { create: modele.perimetres },
                }
              : {}),
          },
        });
        return null;
      }).catch(messageBase);
    },
    "/administration/roles",
  );
  if (erreur) {
    retour("/administration/roles", "erreur", erreur);
  }
  retour(`/administration/roles/${saisie.code}`, "message", "Rôle créé.");
}

const schemaModification = z.object({
  code,
  libelle,
  description,
  actif: z.string().optional(),
});

/**
 * Enregistre un rôle : libellé, activation, permissions (cases), entités
 * (cases) et périmètres (un choix par module). Remplace l'ensemble.
 */
export async function modifierRole(formData: FormData): Promise<void> {
  const lu = schemaModification.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect("/administration/roles");
  }
  const saisie = lu.data;
  const chemin = `/administration/roles/${saisie.code}`;
  const permissions = [...new Set(formData.getAll("permissions").map(String))];
  const entites = [...new Set(formData.getAll("entites").map(String))];
  if (!permissions.every((p) => estPermission(p) && !CATALOGUE_PERMISSIONS[p].reserveeSuperAdmin)) {
    retour(chemin, "erreur", "Permission inconnue ou réservée au super-administrateur.");
  }
  if (!entites.every((e) => (ENTITES as readonly string[]).includes(e))) {
    retour(chemin, "erreur", "Entité inconnue.");
  }
  const perimetres: { module: string; perimetre: Perimetre }[] = [];
  for (const codeModule of Object.keys(PERIMETRES_ADMIS) as CodeModule[]) {
    const valeur = String(formData.get(`perimetre-${codeModule}`) ?? "entite");
    if (!perimetreAdmis(codeModule, valeur)) {
      retour(chemin, "erreur", "Périmètre non admis.");
    }
    if (valeur !== "entite") {
      perimetres.push({ module: codeModule, perimetre: valeur });
    }
  }
  let erreur: string | null = null;
  await avecAutorisation(
    "role.gerer",
    async ({ contexte }) => {
      erreur = await transactionPour(contexte, async (tx) => {
        const role = await tx.role.findUnique({
          where: { code: saisie.code },
          select: { id: true },
        });
        if (!role) {
          return "Rôle introuvable.";
        }
        const entitesRef = await tx.entite.findMany({
          where: { code: { in: entites as (typeof ENTITES)[number][] } },
          select: { id: true },
        });
        await tx.role.update({
          where: { id: role.id },
          data: {
            libelle: saisie.libelle,
            description: saisie.description,
            actif: saisie.actif === "on",
          },
        });
        // Chaque ligne retirée ou ajoutée est journalisée par trigger.
        await tx.rolePermission.deleteMany({
          where: { roleId: role.id, permission: { notIn: permissions } },
        });
        await tx.rolePermission.createMany({
          data: permissions.map((permission) => ({ roleId: role.id, permission })),
          skipDuplicates: true,
        });
        const idsEntites = entitesRef.map((e) => e.id);
        await tx.roleEntite.deleteMany({
          where: { roleId: role.id, entiteId: { notIn: idsEntites } },
        });
        await tx.roleEntite.createMany({
          data: idsEntites.map((entiteId) => ({ roleId: role.id, entiteId })),
          skipDuplicates: true,
        });
        await tx.rolePerimetre.deleteMany({
          where: {
            roleId: role.id,
            NOT: { OR: perimetres.map((p) => ({ module: p.module, perimetre: p.perimetre })) },
          },
        });
        for (const p of perimetres) {
          await tx.rolePerimetre.upsert({
            where: { roleId_module: { roleId: role.id, module: p.module } },
            create: {
              roleId: role.id,
              module: p.module,
              perimetre: p.perimetre,
            },
            update: { perimetre: p.perimetre },
          });
        }
        return null;
      }).catch(messageBase);
    },
    chemin,
  );
  retour(chemin, erreur ? "erreur" : "message", erreur ?? "Rôle enregistré.");
}
