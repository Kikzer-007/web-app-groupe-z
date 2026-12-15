"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import { CODES_MODULES, MODULES, type CodeModule } from "@/lib/authz/catalogue";

/**
 * Modules (FMS lot 0, étape 0.5, écran 4) : activer, désactiver, avec
 * confirmation. Permission `role.gerer` (super-administrateur) ; la base le
 * vérifie aussi (RLS `module_activation`) et refuse de désactiver un module
 * système (CHECK). Un module désactivé est retiré du contexte de chacun dès sa
 * requête suivante : menu masqué, pages et API refusées, données refusées en
 * base.
 */

function retour(cle: "message" | "erreur", texte: string): never {
  revalidatePath("/administration/modules");
  redirect(`/administration/modules?${cle}=${encodeURIComponent(texte)}`);
}

const schema = z.object({
  module: z.enum(CODES_MODULES as [CodeModule, ...CodeModule[]]),
  actif: z.enum(["oui", "non"]),
  confirmation: z.literal("on", { message: "Cochez la confirmation." }),
});

export async function basculerModule(formData: FormData): Promise<void> {
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    retour("erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const { module, actif } = lu.data;
  if (MODULES[module].systeme && actif === "non") {
    retour("erreur", "Un module système ne se désactive pas.");
  }
  const modifies = await avecAutorisation(
    "role.gerer",
    async ({ db }) =>
      (await db.module.updateMany({ where: { code: module }, data: { actif: actif === "oui" } }))
        .count,
    "/administration/modules",
  );
  if (modifies === 0) {
    retour("erreur", "Réservé au super-administrateur.");
  }
  revalidatePath("/", "layout");
  retour(
    "message",
    `Module « ${MODULES[module].libelle} » ${actif === "oui" ? "activé" : "désactivé"}.`,
  );
}
