"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { lireFormulaire, schemaEquipe, schemaNiveau } from "@/lib/referentiels/schemas";
import { schemaActivite } from "@/lib/temps/regles";

/**
 * Référentiels (FMS lot 0, étape 0.6, écran 7) : équipes et niveaux de
 * compétence ; les prestations se gèrent dans Mandats → Prestations. Permission `referentiel.gerer` ; la base le vérifie
 * aussi (RLS) et journalise chaque changement (trigger). Pas de suppression :
 * une ligne qui ne sert plus se désactive.
 */

const CHEMIN = "/administration/referentiels";

function retour(cle: "message" | "erreur", texte: string, ancre: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}#${ancre}`);
}

function lire<T extends z.ZodType>(schema: T, formData: FormData, ancre: string): z.infer<T> {
  const lu = schema.safeParse(lireFormulaire(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.", ancre);
  }
  return lu.data;
}

function messageBase(erreur: unknown, doublon: string): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/Unique constraint|P2002/i.test(texte)) {
    return doublon;
  }
  if (/row-level security|42501|P2025/i.test(texte)) {
    return "Modification refusée.";
  }
  return "L'enregistrement a échoué.";
}

async function executer(
  ancre: string,
  doublon: string,
  ecrire: (acces: Parameters<Parameters<typeof avecAutorisation>[1]>[0]) => Promise<unknown>,
): Promise<never> {
  const erreur = await avecAutorisation(
    "referentiel.gerer",
    (acces) =>
      ecrire(acces).then(
        () => null,
        (e: unknown) => messageBase(e, doublon),
      ),
    CHEMIN,
  );
  retour(erreur ? "erreur" : "message", erreur ?? "Enregistré.", ancre);
}

export async function enregistrerEquipe(formData: FormData): Promise<void> {
  const saisie = lire(schemaEquipe, formData, "equipes");
  await executer("equipes", "Cette équipe existe déjà dans l'entité.", async ({ db }) => {
    const entite = await db.entite.findUniqueOrThrow({
      where: { code: saisie.entite },
      select: { id: true },
    });
    const donnees = {
      entiteId: entite.id,
      libelle: saisie.libelle,
      responsableId: saisie.responsableId ?? null,
      actif: saisie.actif,
    };
    return saisie.id
      ? db.equipe.update({ where: { id: saisie.id }, data: donnees })
      : db.equipe.create({ data: donnees });
  });
}

export async function enregistrerNiveau(formData: FormData): Promise<void> {
  const saisie = lire(schemaNiveau, formData, "niveaux");
  await executer("niveaux", "Ce code ou ce rang est déjà pris.", async ({ db }) => {
    const donnees = { libelle: saisie.libelle, rang: saisie.rang, actif: saisie.actif };
    return saisie.id
      ? db.niveauCompetence.update({ where: { id: saisie.id }, data: donnees })
      : db.niveauCompetence.create({ data: { code: saisie.code, ...donnees } });
  });
}

/** Activités internes (FMS lot 2, étape 2.5) : temps sans client. */
export async function enregistrerActivite(formData: FormData): Promise<void> {
  const saisie = lire(schemaActivite, formData, "activites");
  await executer("activites", "Ce code est déjà pris.", async ({ db }) => {
    const donnees = { libelle: saisie.libelle, ordre: saisie.ordre, actif: saisie.actif };
    return saisie.id
      ? db.activiteInterne.update({ where: { id: saisie.id }, data: donnees })
      : db.activiteInterne.create({ data: { code: saisie.code, ...donnees } });
  });
}
