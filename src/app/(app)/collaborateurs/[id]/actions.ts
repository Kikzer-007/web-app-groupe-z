"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import type { Permission } from "@/lib/authz/permissions";
import {
  schemaAbsence,
  schemaCompetence,
  schemaContrat,
  schemaCoutHoraire,
  schemaFiche,
} from "@/lib/collaborateurs/regles";
import { transactionPour, type DbTransaction } from "@/lib/db";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Fiche collaborateur (FMS lot 0, étape 0.7, écran 8). Chaque action exige sa
 * permission ; la base vérifie aussi le périmètre et, pour les compétences, le
 * responsable d'équipe (RLS). Toutes les écritures sont journalisées
 * (trigger ; coût horaire, taux et type d'absence masqués dans le journal).
 */

function retour(
  utilisateurId: string,
  cle: "message" | "erreur",
  texte: string,
  ancre: string,
): never {
  revalidatePath(`/collaborateurs/${utilisateurId}`);
  revalidatePath("/collaborateurs");
  redirect(`/collaborateurs/${utilisateurId}?${cle}=${encodeURIComponent(texte)}#${ancre}`);
}

function messageBase(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/row-level security|42501|P2025|introuvable/i.test(texte)) {
    return "Modification refusée.";
  }
  if (/check constraint|23514/i.test(texte)) {
    return "Saisie refusée par la base (valeurs incohérentes).";
  }
  return "L'enregistrement a échoué.";
}

/**
 * Lit le formulaire, vérifie la permission, exécute l'écriture dans une
 * transaction sous le contexte de l'utilisateur, puis revient sur la fiche.
 */
async function executer<T extends z.ZodType<{ utilisateurId: string }>>(
  formData: FormData,
  schema: T,
  permission: Permission,
  ancre: string,
  ecrire: (
    tx: DbTransaction,
    saisie: z.infer<T>,
    collaborateurId: string,
    acteurId: string,
  ) => Promise<unknown>,
): Promise<never> {
  const brut = lireFormulaire(formData);
  const lu = schema.safeParse(brut);
  const utilisateurId = typeof brut["utilisateurId"] === "string" ? brut["utilisateurId"] : "";
  if (!lu.success) {
    if (!/^[0-9a-f-]{36}$/.test(utilisateurId)) {
      redirect("/collaborateurs");
    }
    retour(utilisateurId, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.", ancre);
  }
  const saisie = lu.data;
  const erreur = await avecAutorisation(
    permission,
    ({ contexte, utilisateur }) =>
      transactionPour(contexte, async (tx) => {
        const fiche = await tx.collaborateur.findUnique({
          where: { utilisateurId: saisie.utilisateurId },
          select: { id: true },
        });
        if (!fiche) {
          throw new Error("Collaborateur introuvable");
        }
        await ecrire(tx, saisie, fiche.id, utilisateur.id);
      }).then(
        () => null,
        (e: unknown) => messageBase(e),
      ),
    `/collaborateurs/${saisie.utilisateurId}`,
  );
  retour(saisie.utilisateurId, erreur ? "erreur" : "message", erreur ?? "Enregistré.", ancre);
}

export async function enregistrerFiche(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaFiche,
    "collaborateur.modifier",
    "fiche",
    async (tx, s, id, acteur) => {
      if (s.superieurId === s.utilisateurId) {
        throw new Error("check constraint");
      }
      const { count } = await tx.collaborateur.updateMany({
        where: { id },
        data: {
          fonction: s.fonction ?? null,
          equipeId: s.equipeId ?? null,
          superieurId: s.superieurId ?? null,
          statut: s.statut,
          modifieParId: acteur,
        },
      });
      if (count === 0) {
        throw new Error("introuvable");
      }
    },
  );
}

export async function ajouterContrat(formData: FormData): Promise<void> {
  await executer(formData, schemaContrat, "collaborateur.rh.modifier", "rh", (tx, s, id, acteur) =>
    tx.collaborateurContrat.create({
      data: {
        collaborateurId: id,
        dateEntree: new Date(`${s.dateEntree}T00:00:00Z`),
        dateSortie: s.dateSortie ? new Date(`${s.dateSortie}T00:00:00Z`) : null,
        tauxActivite: s.tauxActivite,
        heuresHebdo: s.heuresHebdo ?? null,
        saisiParId: acteur,
      },
    }),
  );
}

export async function ajouterAbsence(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaAbsence,
    "collaborateur.rh.modifier",
    "absences",
    (tx, s, id, acteur) =>
      tx.absence.create({
        data: {
          collaborateurId: id,
          du: new Date(`${s.du}T00:00:00Z`),
          au: new Date(`${s.au}T00:00:00Z`),
          taux: s.taux,
          type: s.type,
          saisieParId: acteur,
        },
      }),
  );
}

export async function ajouterCoutHoraire(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaCoutHoraire,
    "cout_horaire.modifier",
    "cout",
    (tx, s, id, acteur) =>
      tx.coutHoraire.create({
        data: {
          collaborateurId: id,
          valeur: s.valeur,
          valableDu: new Date(`${s.valableDu}T00:00:00Z`),
          valableAu: s.valableAu ? new Date(`${s.valableAu}T00:00:00Z`) : null,
          motif: s.motif,
          saisiParId: acteur,
        },
      }),
  );
}

/**
 * Évaluer une compétence : la permission `competence.modifier` ou le
 * responsable de l'équipe du collaborateur (la base en décide). Niveau vide :
 * l'évaluation est retirée.
 */
export async function evaluerCompetence(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaCompetence,
    "competence.consulter",
    "competences",
    async (tx, s, id, acteur) => {
      if (!s.niveauId) {
        await tx.competence.deleteMany({
          where: { collaborateurId: id, prestationId: s.prestationId },
        });
        return;
      }
      await tx.competence.upsert({
        where: {
          collaborateurId_prestationId: { collaborateurId: id, prestationId: s.prestationId },
        },
        create: {
          collaborateurId: id,
          prestationId: s.prestationId,
          niveauId: s.niveauId,
          evalueParId: acteur,
        },
        update: { niveauId: s.niveauId, evalueParId: acteur, evalueLe: new Date() },
      });
    },
  );
}
