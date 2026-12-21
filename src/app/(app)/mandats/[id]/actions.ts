"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z as zod, type z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import type { Permission } from "@/lib/authz/permissions";
import { transactionPour, type DbTransaction } from "@/lib/db";
import { messageMandat } from "@/lib/mandats/erreurs";
import {
  LIBELLES_ROLE_MEMBRE,
  schemaApercuMandat,
  schemaLigneMandat,
  schemaMembreMandat,
  schemaPrestationMandat,
  schemaResponsableMandat,
  schemaStatutMandat,
  versDate,
} from "@/lib/mandats/regles";
import { schemaLancement } from "@/lib/processus/regles";
import { annulerProcessus, lancerProcessus } from "@/lib/processus/service";
import { lireFormulaire } from "@/lib/referentiels/schemas";

/**
 * Fiche mandat (FMS lot 1, étape 1.3). L'écran vérifie la permission ; la
 * base décide du reste (L1-4 : l'équipe modifie, le responsable et la
 * direction changent l'équipe et clôturent ; cycle de vie par trigger).
 * Toutes les écritures sont journalisées (trigger).
 */

type Onglet = "apercu" | "prestations" | "equipe";

function retour(mandatId: string, onglet: Onglet, cle: "message" | "erreur", texte: string): never {
  revalidatePath(`/mandats/${mandatId}`);
  redirect(`/mandats/${mandatId}?onglet=${onglet}&${cle}=${encodeURIComponent(texte)}`);
}

async function executer<T extends z.ZodType<{ mandatId: string }>>(
  formData: FormData,
  schema: T,
  permission: Permission,
  onglet: Onglet,
  ecrire: (tx: DbTransaction, saisie: z.infer<T>, acteurId: string) => Promise<unknown>,
  succes = "Modifications enregistrées.",
): Promise<never> {
  const brut = lireFormulaire(formData);
  const lu = schema.safeParse(brut);
  const mandatId = typeof brut["mandatId"] === "string" ? brut["mandatId"] : "";
  if (!lu.success) {
    if (!/^[0-9a-f-]{36}$/.test(mandatId)) {
      redirect("/clients");
    }
    retour(mandatId, onglet, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const saisie = lu.data;
  const resultat = await avecAutorisation(
    permission,
    ({ contexte, utilisateur }) =>
      transactionPour(contexte, (tx) => ecrire(tx, saisie, utilisateur.id)).then(
        // Un texte rendu par l'écriture devient le message de succès (précis : « Prestation « X » ajoutée. »).
        (r) => ({ cle: "message" as const, texte: typeof r === "string" ? r : succes }),
        (e: unknown) => ({ cle: "erreur" as const, texte: messageMandat(e) }),
      ),
    `/mandats/${saisie.mandatId}`,
  );
  retour(saisie.mandatId, onglet, resultat.cle, resultat.texte);
}

const nomPersonne = (u: { prenom: string; nom: string } | null | undefined) =>
  u ? `${u.prenom} ${u.nom}` : "La personne";

async function libellePrestation(tx: DbTransaction, prestationId: string): Promise<string> {
  const p = await tx.prestation.findUnique({
    where: { id: prestationId },
    select: { libelle: true },
  });
  return p?.libelle ?? "?";
}

/** Message après un changement de statut, selon le statut atteint. */
const MESSAGE_STATUT: Readonly<Record<string, string>> = {
  en_preparation: "Mandat remis en préparation.",
  actif: "Mandat activé.",
  suspendu: "Mandat suspendu.",
  en_resiliation: "Mandat mis en résiliation.",
  termine: "Mandat terminé.",
};

/** Une mise à jour que RLS écarte ne lève rien : 0 ligne veut dire refus. */
function exigerUneLigne({ count }: { count: number }) {
  if (count === 0) {
    throw new Error("introuvable");
  }
}

export async function enregistrerApercu(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaApercuMandat,
    "mandat.modifier",
    "apercu",
    async (tx, s, acteur) =>
      exigerUneLigne(
        await tx.mandat.updateMany({
          where: { id: s.mandatId },
          data: {
            modeFacturation: s.modeFacturation ?? null,
            exerciceMoisDebut: s.exerciceMoisDebut,
            frequenceComptable: s.frequenceComptable ?? null,
            tvaAssujetti: s.tvaAssujetti ?? null,
            tvaMethode: s.tvaMethode ?? null,
            tvaContrePrestations: s.tvaContrePrestations ?? null,
            tvaPeriodicite: s.tvaPeriodicite ?? null,
            logicielClient: s.logicielClient ?? null,
            logicielTenue: s.logicielTenue ?? null,
            logicielsRemarque: s.logicielsRemarque ?? null,
            assurances: s.assurances,
            remarques: s.remarques ?? null,
            modifieParId: acteur,
          },
        }),
      ),
    "Informations du mandat enregistrées.",
  );
}

export async function changerStatut(formData: FormData): Promise<void> {
  const statut = formData.get("statut");
  // Terminer relève de `mandat.cloturer` ou du responsable : la base tranche.
  await executer(
    formData,
    schemaStatutMandat,
    "mandat.modifier",
    "apercu",
    async (tx, s, acteur) =>
      exigerUneLigne(
        await tx.mandat.updateMany({
          where: { id: s.mandatId },
          data: {
            statut: s.statut,
            motifStatut: s.motif ?? null,
            ...(s.debut ? { debut: versDate(s.debut) } : {}),
            ...(s.fin ? { fin: versDate(s.fin) } : {}),
            modifieParId: acteur,
          },
        }),
      ),
    (typeof statut === "string" ? MESSAGE_STATUT[statut] : undefined) ?? "Statut changé.",
  );
}

export async function ajouterPrestation(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaPrestationMandat,
    "mandat.modifier",
    "prestations",
    async (tx, s) => {
      await tx.mandatPrestation.create({
        data: {
          mandatId: s.mandatId,
          prestationId: s.prestationId,
          realisePar: s.realisePar,
          frequence: s.frequence ?? null,
          remarque: s.remarque ?? null,
        },
      });
      return `Prestation « ${await libellePrestation(tx, s.prestationId)} » ajoutée.`;
    },
  );
}

export async function modifierPrestation(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaPrestationMandat,
    "mandat.modifier",
    "prestations",
    async (tx, s) => {
      exigerUneLigne(
        await tx.mandatPrestation.updateMany({
          where: { mandatId: s.mandatId, prestationId: s.prestationId },
          data: {
            realisePar: s.realisePar,
            frequence: s.frequence ?? null,
            remarque: s.remarque ?? null,
          },
        }),
      );
      return `Prestation « ${await libellePrestation(tx, s.prestationId)} » modifiée.`;
    },
  );
}

export async function retirerPrestation(formData: FormData): Promise<void> {
  await executer(formData, schemaLigneMandat, "mandat.modifier", "prestations", async (tx, s) => {
    const ligne = await tx.mandatPrestation.findFirst({
      where: { id: s.id, mandatId: s.mandatId },
      select: { prestation: { select: { libelle: true } } },
    });
    exigerUneLigne(
      await tx.mandatPrestation.deleteMany({ where: { id: s.id, mandatId: s.mandatId } }),
    );
    return ligne
      ? `Prestation « ${ligne.prestation.libelle} » retirée du mandat.`
      : "Prestation retirée.";
  });
}

export async function ajouterMembre(formData: FormData): Promise<void> {
  await executer(formData, schemaMembreMandat, "mandat.consulter", "equipe", async (tx, s) => {
    const membre = await tx.mandatMembre.create({
      data: { mandatId: s.mandatId, utilisateurId: s.utilisateurId, role: s.role },
      select: { utilisateur: { select: { prenom: true, nom: true } } },
    });
    return `${nomPersonne(membre.utilisateur)} rejoint l'équipe (${LIBELLES_ROLE_MEMBRE[s.role].toLowerCase()}).`;
  });
}

export async function retirerMembre(formData: FormData): Promise<void> {
  await executer(formData, schemaLigneMandat, "mandat.consulter", "equipe", async (tx, s) => {
    const membre = await tx.mandatMembre.findFirst({
      where: { id: s.id, mandatId: s.mandatId },
      select: { utilisateur: { select: { prenom: true, nom: true } } },
    });
    exigerUneLigne(await tx.mandatMembre.deleteMany({ where: { id: s.id, mandatId: s.mandatId } }));
    return membre
      ? `${nomPersonne(membre.utilisateur)} ne fait plus partie de l'équipe.`
      : "Membre retiré.";
  });
}

/**
 * Désigne le responsable : l'ancien reste dans l'équipe comme gestionnaire,
 * le nouveau quitte son rôle précédent. La base garde un seul responsable.
 */
export async function designerResponsable(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaResponsableMandat,
    "mandat.consulter",
    "equipe",
    async (tx, s) => {
      const actuel = await tx.mandatMembre.findFirst({
        where: { mandatId: s.mandatId, role: "responsable" },
      });
      const nouveau = await tx.utilisateur.findUnique({
        where: { id: s.utilisateurId },
        select: { prenom: true, nom: true },
      });
      const message = `${nomPersonne(nouveau)} est maintenant responsable du mandat.`;
      if (actuel?.utilisateurId === s.utilisateurId) {
        return `${nomPersonne(nouveau)} est déjà responsable du mandat.`;
      }
      const dejaMembre = await tx.mandatMembre.findUnique({
        where: { mandatId_utilisateurId: { mandatId: s.mandatId, utilisateurId: s.utilisateurId } },
      });
      if (!actuel) {
        if (dejaMembre) {
          exigerUneLigne(
            await tx.mandatMembre.updateMany({
              where: { id: dejaMembre.id },
              data: { role: "responsable" },
            }),
          );
        } else {
          await tx.mandatMembre.create({
            data: { mandatId: s.mandatId, utilisateurId: s.utilisateurId, role: "responsable" },
          });
        }
        return message;
      }
      // La ligne du responsable change de personne (jamais de mandat sans responsable).
      if (dejaMembre) {
        exigerUneLigne(await tx.mandatMembre.deleteMany({ where: { id: dejaMembre.id } }));
      }
      exigerUneLigne(
        await tx.mandatMembre.updateMany({
          where: { id: actuel.id },
          data: { utilisateurId: s.utilisateurId, depuis: new Date() },
        }),
      );
      await tx.mandatMembre.create({
        data: { mandatId: s.mandatId, utilisateurId: actuel.utilisateurId, role: "gestionnaire" },
      });
      return message;
    },
    "Responsable désigné.",
  );
}

// ---------------------------------------------------------------------------
// FMS lot 2, étape 2.3 : processus lancés sur le mandat.

function retourSuivi(mandatId: string, cle: "message" | "erreur", texte: string): never {
  revalidatePath(`/mandats/${mandatId}`);
  redirect(`/mandats/${mandatId}?onglet=suivi&${cle}=${encodeURIComponent(texte)}#processus`);
}

export async function lancerProcessusAction(formData: FormData): Promise<void> {
  const lu = schemaLancement.safeParse(Object.fromEntries(formData));
  const mandatId = zod.uuid().catch("").parse(formData.get("mandatId"));
  if (!lu.success) {
    retourSuivi(mandatId, "erreur", lu.error.issues[0]?.message ?? "Saisie invalide.");
  }
  const resultat = await avecAutorisation(
    "processus.lancer",
    ({ utilisateur }) => lancerProcessus(utilisateur, lu.data),
    `/mandats/${mandatId}`,
  );
  if (!resultat.ok) {
    retourSuivi(mandatId, "erreur", resultat.erreur);
  }
  retourSuivi(mandatId, "message", "Processus lancé : ses tâches sont créées.");
}

export async function annulerProcessusAction(formData: FormData): Promise<void> {
  const mandatId = zod.uuid().catch("").parse(formData.get("mandatId"));
  const processusId = zod.uuid().safeParse(formData.get("processusId"));
  if (!processusId.success) {
    retourSuivi(mandatId, "erreur", "Processus introuvable.");
  }
  const resultat = await avecAutorisation(
    "processus.lancer",
    ({ utilisateur }) => annulerProcessus(utilisateur, processusId.data),
    `/mandats/${mandatId}`,
  );
  if (!resultat.ok) {
    retourSuivi(mandatId, "erreur", resultat.erreur);
  }
  retourSuivi(mandatId, "message", "Processus annulé avec ses tâches ouvertes.");
}
