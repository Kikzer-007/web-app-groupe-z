"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { schemaSeuilsCharge } from "@/lib/capacite/regles";
import { enregistrerSeuilsCharge, messageSeuilsCharge } from "@/lib/capacite/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

const CHEMIN = "/collaborateurs/capacite";

/**
 * Seuils de charge et cible du taux productif (FMS lot 4, étape 4.1 ; L4-2,
 * L4-5) : `cockpit.parametrer` ; la base garde la sous-occupation sous la
 * surcharge et journalise.
 */
export async function enregistrerSeuilsChargeAction(formData: FormData): Promise<void> {
  const retour = (cle: "message" | "erreur", texte: string): never => {
    revalidatePath(CHEMIN);
    redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}#seuils`);
  };
  const lu = schemaSeuilsCharge.safeParse(lireFormulaire(formData));
  if (!lu.success) retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const s = lu.data!;
  const r = await avecAutorisation(
    "cockpit.parametrer",
    ({ contexte }) =>
      transactionPour(contexte, (tx) => enregistrerSeuilsCharge(tx, s)).then(
        () => ({ cle: "message" as const, texte: "Seuils enregistrés." }),
        (e: unknown) => ({ cle: "erreur" as const, texte: messageSeuilsCharge(e) }),
      ),
    CHEMIN,
  );
  retour(r.cle, r.texte);
}
