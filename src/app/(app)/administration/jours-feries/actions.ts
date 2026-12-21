"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireAnneeFeries, schemaJourFerie } from "@/lib/capacite/regles";
import { messageJourFerie, preremplirJoursFeries } from "@/lib/capacite/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Jours fériés (FMS lot 4, étape 4.0 ; plan § 5.1, § 6) : `jour_ferie.gerer`.
 * La base le vérifie aussi (RLS) et journalise chaque changement.
 */

const CHEMIN = "/administration/jours-feries";

function retour(annee: number, cle: "message" | "erreur", texte: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?annee=${annee}&${cle}=${encodeURIComponent(texte)}`);
}

async function executer(
  annee: number,
  succes: string,
  ecrire: (tx: Parameters<Parameters<typeof transactionPour>[1]>[0]) => Promise<unknown>,
): Promise<never> {
  const r = await avecAutorisation(
    "jour_ferie.gerer",
    ({ contexte }) =>
      transactionPour(contexte, ecrire).then(
        (v) => ({ ok: true as const, v }),
        (e: unknown) => ({ ok: false as const, texte: messageJourFerie(e) }),
      ),
    CHEMIN,
  );
  if (r.ok) {
    retour(annee, "message", typeof r.v === "number" ? succes.replace("{n}", String(r.v)) : succes);
  }
  retour(annee, "erreur", r.texte);
}

export async function enregistrerJourFerieAction(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const lu = schemaJourFerie.safeParse(brut);
  const anneeSaisie = lireAnneeFeries(brut["annee"], new Date().getUTCFullYear());
  if (!lu.success) retour(anneeSaisie, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const s = lu.data!;
  const id = z.string().min(1).optional().catch(undefined).parse(brut["id"]);
  const annee = s.date.getUTCFullYear();
  const donnees = { date: s.date, libelle: s.libelle, canton: s.canton ?? null };
  await executer(annee, id ? "Jour férié modifié." : "Jour férié ajouté.", (tx) =>
    id
      ? tx.jourFerie.update({ where: { id }, data: donnees })
      : tx.jourFerie.create({ data: donnees }),
  );
}

export async function supprimerJourFerieAction(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const annee = lireAnneeFeries(brut["annee"], new Date().getUTCFullYear());
  const id = z.string().min(1).safeParse(brut["id"]);
  if (!id.success) retour(annee, "erreur", "Jour férié inconnu.");
  await executer(annee, "Jour férié supprimé.", (tx) =>
    tx.jourFerie.delete({ where: { id: id.data! } }),
  );
}

export async function preremplirJoursFeriesAction(formData: FormData): Promise<void> {
  const annee = lireAnneeFeries(lireFormulaire(formData)["annee"], new Date().getUTCFullYear());
  await executer(annee, "{n} jour(s) férié(s) vaudois ajouté(s).", (tx) =>
    preremplirJoursFeries(tx, annee),
  );
}
