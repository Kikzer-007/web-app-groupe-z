"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { messageMandat } from "@/lib/mandats/erreurs";
import { schemaCreationMandat } from "@/lib/mandats/regles";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Création d'un mandat fiduciaire (FMS lot 1, étape 1.3) : en préparation,
 * avec son responsable et ses premières prestations. La base attribue le
 * numéro, refuse un second mandat en cours et vérifie l'entité.
 */
export async function creerMandat(formData: FormData): Promise<void> {
  const champs = lireFormulaire(formData);
  const brut = {
    ...champs,
    prestationIds: formData.getAll("prestationIds").filter((v) => typeof v === "string"),
  };
  const lu = schemaCreationMandat.safeParse(brut);
  const clientId = champs["clientId"] ?? "";
  const page = `/mandats/nouveau?client=${encodeURIComponent(clientId)}`;
  if (!lu.success) {
    redirect(
      `${page}&erreur=${encodeURIComponent(lu.error.issues[0]?.message ?? "Saisie invalide.")}`,
    );
  }
  const s = lu.data;
  const resultat = await avecAutorisation(
    "mandat.creer",
    ({ contexte, utilisateur }) =>
      transactionPour(contexte, async (tx) => {
        const entite = await tx.entite.findUniqueOrThrow({
          where: { code: "fiduciaire" },
          select: { id: true },
        });
        const mandat = await tx.mandat.create({
          data: {
            clientId: s.clientId,
            entiteId: entite.id,
            creeParId: utilisateur.id,
            modifieParId: utilisateur.id,
            remarques: s.remarques ?? null,
            membres: { create: [{ utilisateurId: s.responsableId, role: "responsable" }] },
            prestations: {
              create: [...new Set(s.prestationIds)].map((prestationId) => ({ prestationId })),
            },
          },
          select: { id: true },
        });
        return mandat.id;
      }).then(
        (id) => ({ id }),
        (e: unknown) => ({ erreur: messageMandat(e) }),
      ),
    page,
  );
  if ("erreur" in resultat) {
    redirect(`${page}&erreur=${encodeURIComponent(resultat.erreur)}`);
  }
  revalidatePath(`/clients/${s.clientId}`);
  redirect(`/mandats/${resultat.id}?message=${encodeURIComponent("Mandat créé, en préparation.")}`);
}
