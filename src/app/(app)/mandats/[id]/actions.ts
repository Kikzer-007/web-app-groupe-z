"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z as zod, type z } from "zod";
import { avecAutorisation } from "@/lib/authz";
import type { Permission } from "@/lib/authz/permissions";
import { transactionPour, type DbTransaction } from "@/lib/db";
import { messageMandat } from "@/lib/mandats/erreurs";
import {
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
  succes = "Enregistré.",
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
  const erreur = await avecAutorisation(
    permission,
    ({ contexte, utilisateur }) =>
      transactionPour(contexte, (tx) => ecrire(tx, saisie, utilisateur.id)).then(
        () => null,
        (e: unknown) => messageMandat(e),
      ),
    `/mandats/${saisie.mandatId}`,
  );
  retour(saisie.mandatId, onglet, erreur ? "erreur" : "message", erreur ?? succes);
}

/** Une mise à jour que RLS écarte ne lève rien : 0 ligne veut dire refus. */
function exigerUneLigne({ count }: { count: number }) {
  if (count === 0) {
    throw new Error("introuvable");
  }
}

export async function enregistrerApercu(formData: FormData): Promise<void> {
  await executer(formData, schemaApercuMandat, "mandat.modifier", "apercu", async (tx, s, acteur) =>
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
    statut === "termine" ? "Mandat terminé." : "Statut changé.",
  );
}

export async function ajouterPrestation(formData: FormData): Promise<void> {
  await executer(formData, schemaPrestationMandat, "mandat.modifier", "prestations", (tx, s) =>
    tx.mandatPrestation.create({
      data: {
        mandatId: s.mandatId,
        prestationId: s.prestationId,
        realisePar: s.realisePar,
        frequence: s.frequence ?? null,
        remarque: s.remarque ?? null,
      },
    }),
  );
}

export async function modifierPrestation(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaPrestationMandat,
    "mandat.modifier",
    "prestations",
    async (tx, s) =>
      exigerUneLigne(
        await tx.mandatPrestation.updateMany({
          where: { mandatId: s.mandatId, prestationId: s.prestationId },
          data: {
            realisePar: s.realisePar,
            frequence: s.frequence ?? null,
            remarque: s.remarque ?? null,
          },
        }),
      ),
  );
}

export async function retirerPrestation(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaLigneMandat,
    "mandat.modifier",
    "prestations",
    async (tx, s) =>
      exigerUneLigne(
        await tx.mandatPrestation.deleteMany({ where: { id: s.id, mandatId: s.mandatId } }),
      ),
    "Prestation retirée.",
  );
}

export async function ajouterMembre(formData: FormData): Promise<void> {
  await executer(formData, schemaMembreMandat, "mandat.consulter", "equipe", (tx, s) =>
    tx.mandatMembre.create({
      data: { mandatId: s.mandatId, utilisateurId: s.utilisateurId, role: s.role },
    }),
  );
}

export async function retirerMembre(formData: FormData): Promise<void> {
  await executer(
    formData,
    schemaLigneMandat,
    "mandat.consulter",
    "equipe",
    async (tx, s) =>
      exigerUneLigne(
        await tx.mandatMembre.deleteMany({ where: { id: s.id, mandatId: s.mandatId } }),
      ),
    "Membre retiré.",
  );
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
      if (actuel?.utilisateurId === s.utilisateurId) {
        return;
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
        return;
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
