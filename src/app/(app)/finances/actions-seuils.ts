"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { schemaSeuils } from "@/lib/finances/regles";
import { enregistrerSeuils, messageSeuils } from "@/lib/finances/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Seuils de dépassement des budgets (FMS lot 3, étape 3.4 ; L3-5) : réglés
 * par la direction (`finances.parametrer`) ; la base garde l'avertissement
 * sous le dépassement et journalise.
 */
export async function enregistrerSeuilsAction(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const retour = (cle: "message" | "erreur", texte: string): never => {
    revalidatePath("/finances/rentabilite");
    redirect(`/finances/rentabilite?${cle}=${encodeURIComponent(texte)}#seuils`);
  };
  const lu = schemaSeuils.safeParse(brut);
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const s = lu.data!;
  const r = await avecAutorisation(
    "finances.parametrer",
    ({ contexte }) =>
      transactionPour(contexte, (tx) => enregistrerSeuils(tx, s)).then(
        () => ({ cle: "message" as const, texte: "Seuils enregistrés." }),
        (e: unknown) => ({ cle: "erreur" as const, texte: messageSeuils(e) }),
      ),
    "/finances/rentabilite",
  );
  retour(r.cle, r.texte);
}
