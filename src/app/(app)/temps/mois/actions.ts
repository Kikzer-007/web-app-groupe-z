"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { libelleMois, schemaMois } from "@/lib/temps/regles";
import { deverrouillerMois, verrouillerMois } from "@/lib/temps/validation";

const CHEMIN = "/temps/mois";

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function retour(cle: "message" | "erreur", texte: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}`);
}

/** Verrouillage du mois (FMS lot 2, étape 2.6, écran 8), permission `temps.verrouiller`. */
export async function verrouillerMoisAction(formData: FormData): Promise<void> {
  const mois = schemaMois.safeParse(formData.get("mois"));
  if (!mois.success) retour("erreur", "Mois invalide.");
  const deverrouiller = formData.get("intention") === "deverrouiller";
  const resultat = await avecAutorisation(
    "temps.verrouiller",
    ({ utilisateur }) =>
      deverrouiller
        ? deverrouillerMois(utilisateur, mois.data!)
        : verrouillerMois(utilisateur, mois.data!),
    CHEMIN,
  );
  if (!resultat.ok) retour("erreur", resultat.erreur);
  retour(
    "message",
    `${majuscule(libelleMois(mois.data!))} : ${deverrouiller ? "déverrouillé" : "verrouillé"}.`,
  );
}
