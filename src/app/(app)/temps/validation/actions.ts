"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaDecision } from "@/lib/temps/regles";
import { deciderSaisies } from "@/lib/temps/validation";

const CHEMIN = "/temps/validation";

function retour(cle: "message" | "erreur", texte: string): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}`);
}

/**
 * Validation des temps (FMS lot 2, étape 2.6, écran 7) : valider ou refuser
 * en lot les saisies cochées. La base vérifie qui peut valider quoi.
 */
export async function deciderAction(formData: FormData): Promise<void> {
  const lu = schemaDecision.safeParse({
    ids: formData.getAll("id"),
    decision: formData.get("decision"),
    motif: formData.get("motif"),
  });
  if (!lu.success) retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  const resultat = await avecAutorisation(
    "temps.saisir",
    ({ utilisateur }) => deciderSaisies(utilisateur, lu.data!),
    CHEMIN,
  );
  if (!resultat.ok) retour("erreur", resultat.erreur);
  const n = resultat.nombre;
  const s = n > 1 ? "s" : "";
  retour(
    "message",
    lu.data!.decision === "valider"
      ? `${n} saisie${s} validée${s}.`
      : `${n} saisie${s} refusée${s}.`,
  );
}
