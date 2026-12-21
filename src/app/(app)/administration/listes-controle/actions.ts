"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { avecAutorisation } from "@/lib/authz";
import { lireFormulaire } from "@/lib/referentiels/schemas";
import { schemaChecklist, schemaPoint, schemaRetraitPoint } from "@/lib/qualite/regles";
import {
  enregistrerChecklist,
  enregistrerPoint,
  retirerPoint,
  type Resultat,
} from "@/lib/qualite/service";

/**
 * Listes de contrôle (FMS lot 5, étape 5.0 ; plan § 5.1) : `qualite.parametrer`.
 * La base le vérifie aussi (RLS, module ouvert) et journalise chaque changement.
 */

const CHEMIN = "/administration/listes-controle";

function retour(cle: "message" | "erreur", texte: string, ancre = ""): never {
  revalidatePath(CHEMIN);
  redirect(`${CHEMIN}?${cle}=${encodeURIComponent(texte)}${ancre}`);
}

async function executer<T>(
  formData: FormData,
  schema: {
    safeParse: (
      v: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  operation: (utilisateur: UtilisateurConnecte, saisie: T) => Promise<Resultat>,
  succes: string,
): Promise<never> {
  const lu = schema.safeParse(lireFormulaire(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const r = await avecAutorisation(
    "qualite.parametrer",
    ({ utilisateur }) => operation(utilisateur, lu.data),
    CHEMIN,
  );
  if (!r.ok) {
    retour("erreur", r.erreur);
  }
  retour("message", succes, `#liste-${r.id}`);
}

export async function enregistrerChecklistAction(formData: FormData): Promise<void> {
  await executer(formData, schemaChecklist, enregistrerChecklist, "Liste de contrôle enregistrée.");
}

export async function enregistrerPointAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaPoint,
    async (u, s) => {
      const r = await enregistrerPoint(u, s);
      return r.ok ? { ok: true, id: s.checklistId } : r;
    },
    "Point enregistré.",
  );
}

export async function retirerPointAction(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaRetraitPoint,
    async (u, s) => {
      const r = await retirerPoint(u, s);
      return r.ok ? { ok: true, id: s.checklistId } : r;
    },
    "Point retiré.",
  );
}
