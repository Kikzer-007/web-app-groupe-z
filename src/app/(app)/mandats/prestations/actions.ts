"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormulaire, schemaCorrespondance, schemaPrestation } from "@/lib/referentiels/schemas";

/**
 * Catalogue des prestations (FMS lot 1, menu Mandats → Prestations).
 * Permission `referentiel.gerer` (direction, administrateur) ; la base le
 * vérifie aussi (RLS) et journalise chaque changement. Une prestation ne se
 * supprime pas : elle se désactive et reste sur les mandats qui l'utilisent.
 */

const CHEMIN = "/mandats/prestations";

function retour(entite: string, cle: "message" | "erreur", texte: string, ancre: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?entite=${entite}&${cle}=${encodeURIComponent(texte)}#${ancre}`);
}

function message(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/Unique constraint|P2002/i.test(texte)) {
    return "Ce code de prestation existe déjà.";
  }
  if (/n'appartient pas à cette entité/.test(texte)) {
    return "La prestation n'appartient pas à cette entité.";
  }
  if (/row-level security|42501|P2025/i.test(texte)) {
    return "Modification refusée.";
  }
  return "L'enregistrement a échoué.";
}

export async function enregistrerPrestation(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const entite = /^[a-z]+$/.test(brut["entite"] ?? "") ? brut["entite"]! : "fiduciaire";
  const lu = schemaPrestation.safeParse(brut);
  if (!lu.success) {
    retour(entite, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.", "catalogue");
  }
  const saisie = lu.data;
  const erreur = await avecAutorisation(
    "referentiel.gerer",
    async ({ db }) => {
      try {
        const { id: entiteId } = await db.entite.findUniqueOrThrow({
          where: { code: saisie.entite },
          select: { id: true },
        });
        const donnees = {
          libelle: saisie.libelle,
          entiteId,
          unite: saisie.unite,
          tarifHoraireVente: saisie.tarifHoraireVente ?? null,
          ordre: saisie.ordre,
          actif: saisie.actif,
          famille: saisie.famille ?? null,
          description: saisie.description ?? null,
          periodicite: saisie.periodicite ?? null,
        };
        // Le code ne change plus une fois créé : il sert de référence stable.
        await (saisie.id
          ? db.prestation.update({ where: { id: saisie.id }, data: donnees })
          : db.prestation.create({ data: { code: saisie.code, ...donnees } }));
        return null;
      } catch (e) {
        return message(e);
      }
    },
    CHEMIN,
  );
  retour(
    saisie.entite,
    erreur ? "erreur" : "message",
    erreur ?? "Prestation enregistrée.",
    "catalogue",
  );
}

export async function enregistrerCorrespondance(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const lu = schemaCorrespondance.safeParse({
    ...brut,
    prestationIds: formData.getAll("prestationIds").filter((v) => typeof v === "string"),
  });
  const entite = /^[a-z]+$/.test(brut["entite"] ?? "") ? brut["entite"]! : "fiduciaire";
  if (!lu.success) {
    retour(entite, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.", "correspondance");
  }
  const { service, prestationIds } = lu.data;
  const erreur = await avecAutorisation(
    "referentiel.gerer",
    ({ contexte }) =>
      transactionPour(contexte, async (tx) => {
        const { id: entiteId } = await tx.entite.findUniqueOrThrow({
          where: { code: lu.data.entite },
          select: { id: true },
        });
        await tx.correspondanceService.deleteMany({
          where: { entiteId, service, prestationId: { notIn: prestationIds } },
        });
        await tx.correspondanceService.createMany({
          data: prestationIds.map((prestationId) => ({ entiteId, service, prestationId })),
          skipDuplicates: true,
        });
      }).then(
        () => null,
        (e: unknown) => message(e),
      ),
    CHEMIN,
  );
  retour(
    entite,
    erreur ? "erreur" : "message",
    erreur ?? "Correspondance enregistrée.",
    "correspondance",
  );
}
