"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { avecAutorisation } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { schemaHonoraire, schemaStatutHonoraire } from "@/lib/finances/regles";
import {
  changerStatutHonoraire,
  enregistrerHonoraire,
  messageHonoraire,
} from "@/lib/finances/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Honoraires facturés (FMS lot 3, étape 3.1) : saisie, correction, statut.
 * Direction et back-office (`honoraire.saisir`, L3-2) ; la base pose
 * l'entité et l'auteur, vérifie la prestation et journalise (montant masqué).
 * Le formulaire dit où revenir : la liste, ou l'onglet Finances du mandat.
 */

const MESSAGES_STATUT = {
  facture: "Honoraire remis à « facturé ».",
  encaisse: "Honoraire marqué encaissé.",
  annule: "Honoraire annulé : il reste visible et sort des totaux.",
} as const;

type Retour = { cle: "message" | "erreur"; texte: string; mandatId?: string };

function revenir(formData: FormData, annee: string | undefined, r: Retour): never {
  const brut = lireFormulaire(formData);
  const anneeLue = /^\d{4}$/.test(annee ?? "") ? annee : undefined;
  const q = `${anneeLue ? `annee=${anneeLue}&` : ""}${r.cle}=${encodeURIComponent(r.texte)}`;
  const mandatId =
    r.mandatId ??
    (typeof brut["mandatId"] === "string" && /^[0-9a-f-]{36}$/.test(brut["mandatId"])
      ? brut["mandatId"]
      : undefined);
  if (brut["retour"] !== "liste" && mandatId) {
    revalidatePath(`/mandats/${mandatId}`);
    redirect(`/mandats/${mandatId}?onglet=finances&${q}`);
  }
  revalidatePath("/finances/honoraires");
  redirect(`/finances/honoraires?${q}`);
}

export async function enregistrerHonoraireAction(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const annee =
    typeof brut["dateFacture"] === "string" ? brut["dateFacture"].slice(0, 4) : undefined;
  const lu = schemaHonoraire.safeParse(brut);
  if (!lu.success) {
    revenir(formData, annee, {
      cle: "erreur",
      texte: lu.error.issues[0]?.message ?? "Saisie invalide.",
    });
  }
  const s = lu.data;
  const r = await avecAutorisation(
    "honoraire.saisir",
    ({ contexte }): Promise<Retour> =>
      transactionPour(contexte, (tx) => enregistrerHonoraire(tx, s)).then(
        (mandatId) => ({
          cle: "message",
          texte: s.id ? "Honoraire corrigé." : "Honoraire enregistré.",
          mandatId,
        }),
        (e: unknown) => ({ cle: "erreur", texte: messageHonoraire(e) }),
      ),
    "/finances/honoraires",
  );
  revenir(formData, s.dateFacture.slice(0, 4), r);
}

export async function changerStatutHonoraireAction(formData: FormData): Promise<void> {
  const brut = lireFormulaire(formData);
  const annee = typeof brut["annee"] === "string" ? brut["annee"] : undefined;
  const lu = schemaStatutHonoraire.safeParse(brut);
  if (!lu.success) {
    revenir(formData, annee, { cle: "erreur", texte: "Saisie invalide." });
  }
  const s = lu.data;
  const r = await avecAutorisation(
    "honoraire.saisir",
    ({ contexte }): Promise<Retour> =>
      transactionPour(contexte, (tx) => changerStatutHonoraire(tx, s.id, s.statut)).then(
        (mandatId) => ({ cle: "message", texte: MESSAGES_STATUT[s.statut], mandatId }),
        (e: unknown) => ({ cle: "erreur", texte: messageHonoraire(e) }),
      ),
    "/finances/honoraires",
  );
  revenir(formData, annee, r);
}
