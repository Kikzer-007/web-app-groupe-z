"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaRetour } from "@/lib/taches/regles";
import { schemaSemaine, schemaTempsTache } from "@/lib/temps/regles";
import { enregistrerSemaine, retirerSoumission, saisirTempsTache } from "@/lib/temps/service";

/**
 * Ma semaine (FMS lot 2, étape 2.5) : enregistrer la grille, soumettre la
 * semaine, retirer la soumission. Permission `temps.saisir` ; la base contrôle
 * le reste (jours ouverts, statuts, 24 heures).
 */

function retour(
  semaine: string,
  ajouts: readonly string[],
  cle: "message" | "erreur",
  texte: string,
): never {
  revalidatePath("/temps");
  const q = new URLSearchParams({ semaine });
  for (const a of ajouts) q.append("ajout", a);
  q.set(cle, texte);
  redirect(`/temps?${q.toString()}`);
}

export async function enregistrerSemaineAction(formData: FormData): Promise<void> {
  const semaine = schemaSemaine.catch("").parse(formData.get("semaine"));
  const ajouts = formData.getAll("ajout").filter((v): v is string => typeof v === "string");
  if (!semaine) redirect("/temps");
  const cellules: { cle: string; jour: string; valeur: string }[] = [];
  for (const [nom, valeur] of formData.entries()) {
    const m = /^h\|(.+)\|(\d{4}-\d{2}-\d{2})$/.exec(nom);
    if (m && typeof valeur === "string") {
      cellules.push({ cle: m[1]!, jour: m[2]!, valeur });
    }
  }
  const soumettre = formData.get("intention") === "soumettre";
  const resultat = await avecAutorisation(
    "temps.saisir",
    ({ utilisateur }) => enregistrerSemaine(utilisateur, { semaine, cellules, soumettre }),
    "/temps",
  );
  if (!resultat.ok) retour(semaine, ajouts, "erreur", resultat.erreur);
  retour(
    semaine,
    [],
    "message",
    soumettre
      ? resultat.soumises
        ? `Semaine soumise (${resultat.soumises} saisie${resultat.soumises > 1 ? "s" : ""}).`
        : "Rien à soumettre cette semaine."
      : "Semaine enregistrée.",
  );
}

export async function retirerSoumissionAction(formData: FormData): Promise<void> {
  const semaine = schemaSemaine.catch("").parse(formData.get("semaine"));
  if (!semaine) redirect("/temps");
  const resultat = await avecAutorisation(
    "temps.saisir",
    ({ utilisateur }) => retirerSoumission(utilisateur, semaine),
    "/temps",
  );
  if (!resultat.ok) retour(semaine, [], "erreur", resultat.erreur);
  retour(semaine, [], "message", "Soumission retirée : la semaine est de nouveau modifiable.");
}

/** Saisie rapide depuis la fiche d'une tâche (retour sur la fiche). */
export async function saisirTempsTacheAction(formData: FormData): Promise<void> {
  const retourChemin = schemaRetour.parse(formData.get("retour") ?? "/taches");
  const aller = (cle: "message" | "erreur", texte: string): never => {
    revalidatePath(retourChemin);
    redirect(`${retourChemin}?${cle}=${encodeURIComponent(texte)}`);
  };
  const lu = schemaTempsTache.safeParse(Object.fromEntries(formData));
  if (!lu.success) aller("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const resultat = await avecAutorisation(
    "temps.saisir",
    ({ utilisateur }) => saisirTempsTache(utilisateur, lu.data!),
    retourChemin,
  );
  if (!resultat.ok) aller("erreur", resultat.erreur);
  aller("message", "Temps saisi. Il apparaît dans Ma semaine.");
}
