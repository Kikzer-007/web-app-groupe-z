"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { schemaDuree, schemaEffacement, schemaNumeroGroupe } from "@/lib/nlpd/regles";
import { executerEffacement, modifierDuree, rechercherClientParNumero } from "@/lib/nlpd/service";
import { z } from "zod";
import { schemaMotif } from "@/lib/nlpd/regles";
import { effacerProspect } from "@/lib/prospects/service";

/**
 * Server Actions nLPD (administrateur) : recherche d'un client par numéro
 * groupe, exécution de l'effacement (`nlpd.effacer`), durées de conservation.
 */

export async function ouvrirDossierAction(formData: FormData): Promise<void> {
  const lu = schemaNumeroGroupe.safeParse(formData.get("numero") ?? "");
  if (!lu.success) {
    redirect(
      `/administration/nlpd?erreur=${encodeURIComponent(lu.error.issues[0]?.message ?? "Saisie invalide.")}`,
    );
  }
  const numero = lu.data;
  const client = await avecAutorisation(
    "nlpd.exporter",
    ({ db }) => rechercherClientParNumero(db, numero),
    "/administration/nlpd",
  );
  if (!client) {
    redirect(`/administration/nlpd?erreur=${encodeURIComponent(`Aucun client ${numero}.`)}`);
  }
  redirect(`/administration/nlpd/${client.id}`);
}

export async function effacerClientAction(formData: FormData): Promise<void> {
  const clientId = String(formData.get("clientId") ?? "");
  const lu = schemaEffacement.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect(
      `/administration/nlpd/${encodeURIComponent(clientId)}?erreur=${encodeURIComponent(lu.error.issues[0]?.message ?? "Saisie invalide.")}`,
    );
  }
  const saisie = lu.data;
  const resultat = await avecAutorisation(
    "nlpd.effacer",
    ({ utilisateur }) => executerEffacement(utilisateur, saisie),
    `/administration/nlpd/${clientId}`,
  );
  revalidatePath("/administration/nlpd");
  if (!resultat.ok) {
    redirect(`/administration/nlpd/${clientId}?erreur=${encodeURIComponent(resultat.erreur)}`);
  }
  redirect(
    `/administration/nlpd/${clientId}?message=${encodeURIComponent("Effacement exécuté. Le rapport est ci-dessous.")}`,
  );
}

export async function modifierDureeAction(formData: FormData): Promise<void> {
  const lu = schemaDuree.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect(
      `/administration/conservation?erreur=${encodeURIComponent(lu.error.issues[0]?.message ?? "Saisie invalide.")}`,
    );
  }
  const saisie = lu.data;
  await avecAutorisation(
    "nlpd.effacer",
    ({ utilisateur }) => modifierDuree(utilisateur, saisie),
    "/administration/conservation",
  );
  revalidatePath("/administration/conservation");
  redirect(`/administration/conservation?message=${encodeURIComponent("Durée enregistrée.")}`);
}

const schemaEffacementProspect = z.object({
  prospectId: z.uuid(),
  motif: schemaMotif,
  confirmation: z.literal("on", { message: "Cochez la case de confirmation" }),
});

/** Effacement d'un prospect (FMS lot 5, étape 5.3) : fiche, opportunités, contenu du journal. */
export async function effacerProspectAction(formData: FormData): Promise<void> {
  const lu = schemaEffacementProspect.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    redirect(
      `/administration/nlpd?erreur=${encodeURIComponent(lu.error.issues[0]?.message ?? "Saisie invalide.")}`,
    );
  }
  const resultat = await avecAutorisation(
    "nlpd.effacer",
    ({ utilisateur }) => effacerProspect(utilisateur, lu.data.prospectId),
    "/administration/nlpd",
  );
  revalidatePath("/administration/nlpd");
  if (!resultat.ok) {
    redirect(`/administration/nlpd?erreur=${encodeURIComponent(resultat.erreur)}`);
  }
  redirect(`/administration/nlpd?message=${encodeURIComponent("Prospect effacé.")}`);
}
