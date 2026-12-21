"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour, type DbTransaction } from "@/lib/db";
import {
  schemaCopieBudget,
  schemaLigneBudget,
  schemaSuppressionBudget,
} from "@/lib/finances/regles";
import {
  copierBudget,
  enregistrerLigneBudget,
  messageBudget,
  supprimerLigneBudget,
} from "@/lib/finances/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Onglet Finances de la fiche mandat (FMS lot 3, étape 3.0). Le responsable
 * du mandat tient le budget sans permission du module : l'écran exige
 * seulement de voir le mandat ; la base décide (app_peut_gerer_budget) et
 * journalise chaque ligne.
 */

function retour(
  mandatId: string,
  annee: number | null,
  cle: "message" | "erreur",
  texte: string,
): never {
  revalidatePath(`/mandats/${mandatId}`);
  const a = annee ? `&annee=${annee}` : "";
  redirect(`/mandats/${mandatId}?onglet=finances${a}&${cle}=${encodeURIComponent(texte)}`);
}

async function executer<T extends z.ZodType<{ mandatId: string; annee?: number; vers?: number }>>(
  formData: FormData,
  schema: T,
  ecrire: (tx: DbTransaction, saisie: z.infer<T>) => Promise<string>,
): Promise<never> {
  const brut = lireFormulaire(formData);
  const mandatId = typeof brut["mandatId"] === "string" ? brut["mandatId"] : "";
  const anneeBrute = Number(brut["annee"] ?? brut["vers"]);
  const annee = Number.isInteger(anneeBrute) ? anneeBrute : null;
  if (!/^[0-9a-f-]{36}$/.test(mandatId)) {
    redirect("/mandats");
  }
  const lu = schema.safeParse(brut);
  if (!lu.success) {
    retour(mandatId, annee, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  const resultat = await avecAutorisation(
    "mandat.consulter",
    ({ contexte }) =>
      transactionPour(contexte, (tx) => ecrire(tx, saisie)).then(
        (message) => ({ cle: "message" as const, texte: message }),
        (e: unknown) => ({ cle: "erreur" as const, texte: messageBudget(e) }),
      ),
    `/mandats/${mandatId}`,
  );
  retour(mandatId, saisie.annee ?? saisie.vers ?? annee, resultat.cle, resultat.texte);
}

export async function enregistrerLigneBudgetAction(formData: FormData): Promise<void> {
  await executer(formData, schemaLigneBudget, async (tx, s) => {
    await enregistrerLigneBudget(tx, s);
    const libelle = s.prestationId
      ? ((
          await tx.prestation.findUnique({
            where: { id: s.prestationId },
            select: { libelle: true },
          })
        )?.libelle ?? "Prestation")
      : "Tout le mandat";
    return s.id
      ? `Ligne « ${libelle} » du budget ${s.annee} modifiée.`
      : `Ligne « ${libelle} » ajoutée au budget ${s.annee}.`;
  });
}

export async function supprimerLigneBudgetAction(formData: FormData): Promise<void> {
  await executer(formData, schemaSuppressionBudget, async (tx, s) => {
    const ligne = await tx.budgetMandat.findFirst({
      where: { id: s.id, mandatId: s.mandatId },
      select: { annee: true, prestation: { select: { libelle: true } } },
    });
    await supprimerLigneBudget(tx, s.id, s.mandatId);
    return ligne
      ? `Ligne « ${ligne.prestation?.libelle ?? "Tout le mandat"} » supprimée du budget ${ligne.annee}.`
      : "Ligne de budget supprimée.";
  });
}

export async function copierBudgetAction(formData: FormData): Promise<void> {
  await executer(formData, schemaCopieBudget, async (tx, s) => {
    const n = await copierBudget(tx, s.mandatId, s.de, s.vers);
    return n === 0
      ? `Rien à reprendre : le budget ${s.vers} a déjà toutes les lignes de ${s.de}.`
      : `${n} ligne${n > 1 ? "s" : ""} reprise${n > 1 ? "s" : ""} du budget ${s.de}.`;
  });
}
