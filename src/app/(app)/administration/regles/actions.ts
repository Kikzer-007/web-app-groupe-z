"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { estCodeRegle } from "@/lib/regles/parametres";
import { lireParametresFormulaire } from "@/lib/regles/saisie";
import { activerRegle, modifierParametresRegle } from "@/lib/regles/service";

/**
 * Server Actions des règles d'automatisation : seuils et activation, permission
 * `regle.gerer`, écriture sous RLS (journalisée par trigger avec l'auteur).
 */
const schemaCode = z.string().regex(/^[a-z][a-z0-9_]{2,63}$/);

function retour(code: string, cle: "message" | "erreur", texte: string): never {
  redirect(`/administration/regles/${code}?${cle}=${encodeURIComponent(texte)}`);
}

export async function modifierParametresAction(formData: FormData): Promise<void> {
  const code = schemaCode.safeParse(formData.get("code"));
  if (!code.success || !estCodeRegle(code.data)) {
    redirect("/administration/regles");
  }
  const codeRegle = code.data;
  const lecture = lireParametresFormulaire(codeRegle, formData);
  if (!lecture.ok) {
    const [champ, message] = Object.entries(lecture.erreurs)[0] ?? ["", "Saisie invalide."];
    retour(codeRegle, "erreur", `${champ ? `${champ} : ` : ""}${message}`);
  }
  const parametres = lecture.parametres;
  const resultat = await avecAutorisation(
    "regle.gerer",
    ({ utilisateur }) => modifierParametresRegle(utilisateur, codeRegle, parametres),
    `/administration/regles/${codeRegle}`,
  );
  revalidatePath("/administration/regles");
  if (!resultat.ok) {
    retour(codeRegle, "erreur", resultat.erreur);
  }
  retour(codeRegle, "message", "Paramètres enregistrés.");
}

export async function activerRegleAction(formData: FormData): Promise<void> {
  const code = schemaCode.safeParse(formData.get("code"));
  if (!code.success) {
    redirect("/administration/regles");
  }
  const codeRegle = code.data;
  const active = formData.get("active") === "1";
  const resultat = await avecAutorisation(
    "regle.gerer",
    ({ utilisateur }) => activerRegle(utilisateur, codeRegle, active),
    `/administration/regles/${codeRegle}`,
  );
  revalidatePath("/administration/regles");
  if (!resultat.ok) {
    retour(codeRegle, "erreur", resultat.erreur);
  }
  retour(
    codeRegle,
    "message",
    active
      ? "Règle activée : elle agit dès le prochain événement."
      : "Règle désactivée : elle ne crée plus de tâches, d'alertes ni d'opportunités.",
  );
}
