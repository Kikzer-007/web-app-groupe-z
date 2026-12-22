import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour, type ContexteAcces, type DbTransaction, type Prisma } from "@/lib/db";
import { messageMandat } from "@/lib/mandats/erreurs";
import { ajouterServiceClient } from "@/lib/opportunites/service";
import { signalerMandatFiduciaire } from "@/lib/regles/internes";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  ajouterJours,
  budgetDepuisLignes,
  JOURS_VALIDITE,
  messageOffre,
  statutApres,
  type FiltresOffres,
  type SaisieEnteteOffre,
  type SaisieLigneOffre,
  type SaisieNouvelleOffre,
  type SaisieStatutOffre,
} from "./regles";

/**
 * Offres (FMS lot 5, étape 5.4 ; D8), sous RLS : celles des entités du
 * collaborateur (et celles qu'il suit), si l'opportunité lui est visible. La
 * base attribue le numéro, tient le total et le cycle de vie ; l'application
 * fait suivre l'opportunité (offre en cours, signée, perdue) et prépare le
 * mandat fiduciaire depuis une offre acceptée.
 */

export type Resultat = { ok: true; id: string; message?: string } | { ok: false; erreur: string };

const echec = (erreur: unknown, defaut: string): Resultat => ({
  ok: false,
  erreur: messageOffre(erreur) ?? defaut,
});

const TITULAIRE = {
  titre: true,
  statut: true,
  service: true,
  clientId: true,
  prospectId: true,
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  prospect: { select: { id: true, nom: true } },
} satisfies Prisma.OpportuniteSelect;

export const SELECTION_OFFRE = {
  id: true,
  numero: true,
  statut: true,
  dateOffre: true,
  valableJusqua: true,
  envoyeeLe: true,
  relanceLe: true,
  reponduLe: true,
  montantTotal: true,
  responsableId: true,
  createdAt: true,
  entite: { select: { code: true } },
  responsable: { select: { prenom: true, nom: true } },
  opportunite: { select: { id: true, ...TITULAIRE } },
  motifRefusRef: { select: { libelle: true } },
  motifRefus: true,
  _count: { select: { lignes: true } },
} satisfies Prisma.OffreSelect;

const ETATS: Readonly<Record<FiltresOffres["etat"], Prisma.OffreWhereInput>> = {
  en_cours: { statut: { in: ["brouillon", "envoyee"] } },
  envoyees: { statut: "envoyee" },
  a_relancer: { statut: "envoyee" },
  acceptees: { statut: "acceptee" },
  refusees: { statut: "refusee" },
  expirees: { statut: "expiree" },
  toutes: {},
};

/** Liste des offres : à relancer d'abord (relance la plus ancienne), puis les plus récentes. */
export async function chargerOffres(
  tx: DbTransaction,
  utilisateurId: string,
  filtres: FiltresOffres,
  plafond: number,
  aujourdhui = aujourdhuiUtc(),
) {
  return tx.offre.findMany({
    where: {
      ...ETATS[filtres.etat],
      ...(filtres.etat === "a_relancer" ? { relanceLe: { lte: aujourdhui } } : {}),
      ...(filtres.vue === "mes" ? { responsableId: utilisateurId } : {}),
      ...(filtres.entite ? { entite: { code: filtres.entite } } : {}),
      ...(filtres.opportunite ? { opportuniteId: filtres.opportunite } : {}),
    },
    orderBy: [{ relanceLe: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: plafond,
    select: SELECTION_OFFRE,
  });
}

export async function chargerOffre(tx: DbTransaction, id: string) {
  return tx.offre.findUnique({
    where: { id },
    select: {
      ...SELECTION_OFFRE,
      introduction: true,
      mandat: { select: { id: true, numero: true } },
      creePar: { select: { prenom: true, nom: true } },
      lignes: {
        orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          ordre: true,
          prestationId: true,
          libelle: true,
          quantite: true,
          unite: true,
          prixUnitaire: true,
          montant: true,
          remarque: true,
          prestation: { select: { libelle: true } },
        },
      },
    },
  });
}
export type OffreDetaillee = NonNullable<Awaited<ReturnType<typeof chargerOffre>>>;

/** Lignes d'export (une par ligne d'offre), sous les mêmes filtres que la liste. */
export async function chargerLignesOffres(
  tx: DbTransaction,
  utilisateurId: string,
  filtres: FiltresOffres,
  plafond: number,
) {
  const offres = await chargerOffres(tx, utilisateurId, filtres, plafond);
  const lignes = await tx.offreLigne.findMany({
    where: { offreId: { in: offres.map((o) => o.id) } },
    orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
    take: plafond,
    select: {
      offreId: true,
      libelle: true,
      quantite: true,
      unite: true,
      prixUnitaire: true,
      montant: true,
      remarque: true,
      prestation: { select: { code: true, libelle: true } },
    },
  });
  const parId = new Map(offres.map((o) => [o.id, o]));
  return lignes.map((l) => ({ ...l, offre: parId.get(l.offreId)! }));
}

/** Opportunités ouvertes de mes entités, pour « Nouvelle offre ». */
export async function chargerOpportunitesOuvertes(tx: DbTransaction, entites: readonly string[]) {
  return tx.opportunite.findMany({
    where: {
      statut: { in: ["detectee", "proposee", "offre_en_cours"] },
      entite: { code: { in: [...entites] as ("courtage" | "fiduciaire" | "informatique")[] } },
      OR: [{ clientId: null }, { client: { statut: { not: "efface" } } }],
    },
    orderBy: [{ changeStatutLe: "desc" }],
    take: 300,
    select: { id: true, ...TITULAIRE, entite: { select: { code: true } } },
  });
}

/** Prestations de l'entité de l'offre, pour les lignes. */
export async function chargerPrestationsOffre(tx: DbTransaction, entite: string) {
  return tx.prestation.findMany({
    where: { actif: true, entite: { code: entite as "courtage" | "fiduciaire" | "informatique" } },
    orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
    select: { id: true, libelle: true, unite: true, tarifHoraireVente: true },
  });
}

/** Responsables possibles : comptes actifs qui détiennent `offre.gerer` (jamais par nom de rôle). */
export async function chargerResponsablesOffre(tx: DbTransaction) {
  return tx.utilisateur.findMany({
    where: {
      actif: true,
      AND: [
        {
          OR: [
            {
              roles: {
                some: {
                  role: { actif: true, permissions: { some: { permission: "offre.gerer" } } },
                },
              },
            },
            { permissions: { some: { permission: "offre.gerer", effet: "octroi" } } },
          ],
        },
        { permissions: { none: { permission: "offre.gerer", effet: "restriction" } } },
      ],
    },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
}

// --- Écritures -----------------------------------------------------------------------------------

/** Nouvelle offre, en brouillon ; l'opportunité passe « offre en cours ». */
export async function creerOffre(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieNouvelleOffre,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const o = await tx.opportunite.findUnique({
        where: { id: saisie.opportuniteId },
        select: {
          id: true,
          statut: true,
          responsableId: true,
          responsable: { select: { actif: true } },
          entite: { select: { code: true } },
        },
      });
      if (!o || !utilisateur.entites.includes(o.entite.code)) {
        return { ok: false as const, erreur: "Opportunité introuvable." };
      }
      const aujourdhui = aujourdhuiUtc();
      const cree = await tx.offre.create({
        data: {
          opportuniteId: o.id,
          entiteId: "", // recopiée par la base depuis l'opportunité
          responsableId:
            saisie.responsableId ?? (o.responsable.actif ? o.responsableId : utilisateur.id),
          dateOffre: aujourdhui,
          valableJusqua: saisie.valableJusqua ?? ajouterJours(aujourdhui, JOURS_VALIDITE),
          introduction: saisie.introduction ?? null,
        },
        select: { id: true },
      });
      if (o.statut === "detectee" || o.statut === "proposee") {
        await tx.opportunite.update({
          where: { id: o.id },
          data: { statut: "offre_en_cours", changeStatutLe: new Date() },
        });
      }
      return { ok: true as const, id: cree.id, message: "Offre créée, en brouillon." };
    });
  } catch (erreur) {
    return echec(erreur, "L'offre n'a pas pu être créée.");
  }
}

export async function modifierEnteteOffre(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieEnteteOffre,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.offre.updateMany({
        where: { id: saisie.offreId },
        data: {
          dateOffre: saisie.dateOffre,
          valableJusqua: saisie.valableJusqua,
          introduction: saisie.introduction ?? null,
          responsableId: saisie.responsableId,
        },
      });
      return n.count === 1
        ? { ok: true as const, id: saisie.offreId, message: "Offre enregistrée." }
        : { ok: false as const, erreur: "Vous ne pouvez pas modifier cette offre." };
    });
  } catch (erreur) {
    return echec(erreur, "L'offre n'a pas pu être enregistrée.");
  }
}

export async function enregistrerLigneOffre(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieLigneOffre,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const prestation = saisie.prestationId
        ? await tx.prestation.findUnique({
            where: { id: saisie.prestationId },
            select: { libelle: true },
          })
        : null;
      const data = {
        prestationId: saisie.prestationId ?? null,
        libelle: saisie.libelle ?? prestation?.libelle ?? "",
        quantite: saisie.quantite,
        unite: saisie.unite,
        prixUnitaire: saisie.prixUnitaire,
        remarque: saisie.remarque ?? null,
      };
      if (saisie.ligneId) {
        const n = await tx.offreLigne.updateMany({
          where: { id: saisie.ligneId, offreId: saisie.offreId },
          data,
        });
        return n.count === 1
          ? { ok: true as const, id: saisie.ligneId, message: "Ligne enregistrée." }
          : { ok: false as const, erreur: "Ligne introuvable." };
      }
      const offre = await tx.offre.findUnique({
        where: { id: saisie.offreId },
        select: { id: true, _count: { select: { lignes: true } } },
      });
      if (!offre) return { ok: false as const, erreur: "Offre introuvable." };
      const cree = await tx.offreLigne.create({
        data: { ...data, offreId: offre.id, ordre: offre._count.lignes + 1 },
        select: { id: true },
      });
      return { ok: true as const, id: cree.id, message: "Ligne ajoutée." };
    });
  } catch (erreur) {
    return echec(erreur, "La ligne n'a pas pu être enregistrée.");
  }
}

export async function supprimerLigneOffre(
  utilisateur: UtilisateurConnecte,
  offreId: string,
  ligneId: string,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.offreLigne.deleteMany({ where: { id: ligneId, offreId } });
      return n.count === 1
        ? { ok: true as const, id: ligneId, message: "Ligne retirée." }
        : { ok: false as const, erreur: "Ligne introuvable." };
    });
  } catch (erreur) {
    return echec(erreur, "La ligne n'a pas pu être retirée.");
  }
}

/** Un brouillon s'efface ; une offre envoyée reste (historique). */
export async function supprimerOffre(
  utilisateur: UtilisateurConnecte,
  offreId: string,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.offre.deleteMany({ where: { id: offreId, statut: "brouillon" } });
      return n.count === 1
        ? { ok: true as const, id: offreId, message: "Brouillon supprimé." }
        : { ok: false as const, erreur: "Seul un brouillon se supprime." };
    });
  } catch (erreur) {
    return echec(erreur, "L'offre n'a pas pu être supprimée.");
  }
}

export async function reporterRelance(
  utilisateur: UtilisateurConnecte,
  offreId: string,
  relanceLe: Date,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx) => {
      const n = await tx.offre.updateMany({
        where: { id: offreId, statut: "envoyee" },
        data: { relanceLe },
      });
      return n.count === 1
        ? { ok: true as const, id: offreId, message: "Relance reportée." }
        : { ok: false as const, erreur: "Seule une offre envoyée se relance." };
    });
  } catch (erreur) {
    return echec(erreur, "La relance n'a pas pu être reportée.");
  }
}

/**
 * Cycle de vie : envoyer, revenir au brouillon, accepter, refuser, expirer.
 * L'opportunité suit : envoyée → « offre en cours » avec le montant de
 * l'offre ; acceptée → « signée », service ajouté au client ; refusée →
 * « perdue » avec le motif, si demandé et si aucune autre offre n'est en cours.
 */
export async function changerStatutOffre(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieStatutOffre,
): Promise<Resultat> {
  let mandat: { clientId: string; services: string[]; depuis: Date | null } | null = null;
  let resultat: Resultat;
  try {
    resultat = await transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
      const offre = await tx.offre.findUnique({
        where: { id: saisie.offreId },
        select: {
          id: true,
          statut: true,
          montantTotal: true,
          opportunite: {
            select: {
              id: true,
              statut: true,
              clientId: true,
              entiteId: true,
              service: true,
              entite: { select: { code: true } },
            },
          },
        },
      });
      if (!offre) return { ok: false, erreur: "Offre introuvable." };
      const o = offre.opportunite;
      const statut = statutApres(saisie.action);
      if (statut === "acceptee" && o.statut === "perdue") {
        return { ok: false, erreur: "L'opportunité est perdue : rouvrez-la avant d'accepter." };
      }
      await tx.offre.update({
        where: { id: offre.id },
        data: {
          statut,
          ...(statut === "refusee"
            ? { motifRefusId: saisie.motifRefusId ?? null, motifRefus: saisie.motifRefus ?? null }
            : {}),
        },
      });
      let message = "Offre mise à jour.";
      if (statut === "envoyee") {
        message = "Offre marquée envoyée. Pensez à la relancer.";
        if (o.statut === "detectee" || o.statut === "proposee" || o.statut === "offre_en_cours") {
          await tx.opportunite.update({
            where: { id: o.id },
            data: {
              montantEstime: offre.montantTotal,
              ...(o.statut !== "offre_en_cours"
                ? { statut: "offre_en_cours", changeStatutLe: new Date() }
                : {}),
            },
          });
        }
      } else if (statut === "acceptee") {
        message = "Offre acceptée : l'opportunité est signée.";
        if (o.statut !== "signee" && o.clientId) {
          await tx.opportunite.update({
            where: { id: o.id },
            data: {
              statut: "signee",
              changeStatutLe: new Date(),
              montantEstime: offre.montantTotal,
            },
          });
          const ajout = await ajouterServiceClient(tx, utilisateur, {
            ...o,
            clientId: o.clientId,
          });
          message += ajout.message;
          mandat = ajout.mandat;
        }
      } else if (statut === "refusee") {
        message = "Offre refusée.";
        const autres = await tx.offre.count({
          where: {
            opportuniteId: o.id,
            id: { not: offre.id },
            statut: { in: ["brouillon", "envoyee"] },
          },
        });
        if (
          saisie.perdreOpportunite &&
          autres === 0 &&
          o.statut !== "signee" &&
          o.statut !== "perdue"
        ) {
          await tx.opportunite.update({
            where: { id: o.id },
            data: {
              statut: "perdue",
              changeStatutLe: new Date(),
              motifPerteId: saisie.motifRefusId ?? null,
              motifPerte: saisie.motifRefus ?? null,
            },
          });
          message += " L'opportunité est perdue.";
        }
      } else if (statut === "brouillon") {
        message = "Offre revenue au brouillon : modifiez-la, puis renvoyez-la.";
      } else if (statut === "expiree") {
        message = "Offre expirée.";
      }
      return { ok: true, id: offre.id, message };
    });
  } catch (erreur) {
    return echec(erreur, "L'offre n'a pas pu être mise à jour.");
  }
  if (mandat) {
    const m: { clientId: string; services: string[]; depuis: Date | null } = mandat;
    await signalerMandatFiduciaire(m.clientId, m, utilisateur.contexte.requete);
  }
  return resultat;
}

/**
 * « Préparer le mandat » (fiduciaire, offre acceptée) : un mandat en
 * préparation avec les prestations de l'offre et un budget de l'année repris
 * des lignes, que le responsable modifie. Si le client a déjà un mandat en
 * cours, l'offre l'enrichit (prestations manquantes, budget de l'année s'il
 * n'en a pas). Rien ne s'active seul (principe 6).
 */
export async function preparerMandat(
  utilisateur: UtilisateurConnecte,
  offreId: string,
): Promise<Resultat> {
  try {
    return await transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
      const offre = await tx.offre.findUnique({
        where: { id: offreId },
        select: {
          id: true,
          statut: true,
          mandatId: true,
          responsableId: true,
          entiteId: true,
          entite: { select: { code: true } },
          opportunite: { select: { clientId: true } },
          lignes: {
            select: { prestationId: true, quantite: true, unite: true, prixUnitaire: true },
          },
        },
      });
      if (!offre) return { ok: false, erreur: "Offre introuvable." };
      if (offre.entite.code !== "fiduciaire") {
        return { ok: false, erreur: "Seule une offre de la fiduciaire prépare un mandat." };
      }
      if (offre.statut !== "acceptee" || !offre.opportunite.clientId) {
        return { ok: false, erreur: "Seule une offre acceptée prépare un mandat." };
      }
      if (offre.mandatId) return { ok: false, erreur: "Le mandat est déjà préparé." };
      const clientId = offre.opportunite.clientId;
      const prestations = [
        ...new Set(offre.lignes.map((l) => l.prestationId).filter((p): p is string => !!p)),
      ];
      const existant = await tx.mandat.findFirst({
        where: {
          clientId,
          entiteId: offre.entiteId,
          statut: { in: ["en_preparation", "actif", "suspendu", "en_resiliation"] },
        },
        select: { id: true, numero: true },
      });
      let mandatId: string;
      let message: string;
      if (existant) {
        const [peut] = await tx.$queryRaw<{ ok: boolean }[]>`
          SELECT app_peut_modifier_mandat(${existant.id}) AS ok`;
        if (!peut?.ok) {
          return {
            ok: false,
            erreur: `Le client a déjà le mandat ${existant.numero} : son responsable y ajoute les prestations.`,
          };
        }
        await tx.mandatPrestation.createMany({
          data: prestations.map((prestationId) => ({ mandatId: existant.id, prestationId })),
          skipDuplicates: true,
        });
        mandatId = existant.id;
        message = `Prestations ajoutées au mandat ${existant.numero}.`;
      } else {
        if (!utilisateur.permissions.includes("mandat.creer")) {
          return {
            ok: false,
            erreur: "La préparation du mandat demande le droit de créer un mandat.",
          };
        }
        const cree = await tx.mandat.create({
          data: {
            clientId,
            entiteId: offre.entiteId,
            creeParId: utilisateur.id,
            modifieParId: utilisateur.id,
            remarques: "Préparé depuis l'offre acceptée.",
            membres: { create: [{ utilisateurId: offre.responsableId, role: "responsable" }] },
            prestations: { create: prestations.map((prestationId) => ({ prestationId })) },
          },
          select: { id: true, numero: true },
        });
        mandatId = cree.id;
        message = `Mandat ${cree.numero} préparé.`;
      }
      // Budget de l'année, repris des lignes, si le mandat n'en a pas encore.
      const annee = aujourdhuiUtc().getUTCFullYear();
      const [budget] = await tx.$queryRaw<{ ok: boolean }[]>`
        SELECT app_peut_gerer_budget(${mandatId}) AS ok`;
      const lignesBudget = budgetDepuisLignes(
        offre.lignes.map((l) => ({
          prestationId: l.prestationId,
          quantite: Number(l.quantite),
          unite: l.unite,
          prixUnitaire: Number(l.prixUnitaire),
        })),
      );
      if (lignesBudget.length > 0) {
        const dejaBudget = budget?.ok
          ? await tx.budgetMandat.count({ where: { mandatId, annee } })
          : 0;
        if (!budget?.ok) {
          message += " Le budget n'a pas été repris : droit de gérer le budget requis.";
        } else if (dejaBudget > 0) {
          message += ` Le budget ${annee} existait déjà : il n'a pas été modifié.`;
        } else {
          await tx.budgetMandat.createMany({
            data: lignesBudget.map((b) => ({
              mandatId,
              annee,
              prestationId: b.prestationId,
              minutes: b.minutes,
              montant: b.montant,
              tarifHoraire: b.tarifHoraire,
              remarque: "Repris de l'offre",
              modifieParId: utilisateur.id,
            })),
          });
          message += ` Budget ${annee} repris de l'offre.`;
        }
      }
      await tx.offre.update({ where: { id: offre.id }, data: { mandatId } });
      return { ok: true, id: mandatId, message };
    });
  } catch (erreur) {
    return { ok: false, erreur: messageOffre(erreur) ?? messageMandat(erreur) };
  }
}

// --- Tâche quotidienne -------------------------------------------------------------------------

export const ACTEUR_OFFRES = "offres";

/** Une offre envoyée dont la validité est passée devient « expirée ». */
export async function expirerOffres(
  options: { requete?: ContexteAcces["requete"] } = {},
): Promise<{ offres: number }> {
  const contexte: ContexteAcces = {
    type: "systeme",
    libelle: ACTEUR_OFFRES,
    requete: options.requete,
  };
  const [ligne] = await transactionPour(
    contexte,
    (tx) => tx.$queryRaw<{ n: number }[]>`SELECT app_expirer_offres() AS n`,
  );
  return { offres: Number(ligne?.n ?? 0) };
}

/** L'offre et l'adresse de son destinataire, pour le PDF. */
export async function chargerOffrePourPdf(tx: DbTransaction, id: string) {
  const offre = await chargerOffre(tx, id);
  if (!offre) return null;
  const [entite, client, prospect] = await Promise.all([
    tx.entite.findFirstOrThrow({ where: { code: offre.entite.code }, select: { nom: true } }),
    offre.opportunite.clientId
      ? tx.client.findUnique({
          where: { id: offre.opportunite.clientId },
          select: {
            nom: true,
            numeroGroupe: true,
            adresseRue: true,
            adresseNumero: true,
            adresseComplement: true,
            npa: true,
            localite: true,
            pays: true,
          },
        })
      : null,
    offre.opportunite.prospectId
      ? tx.prospect.findUnique({
          where: { id: offre.opportunite.prospectId },
          select: { nom: true, contact: true, localite: true },
        })
      : null,
  ]);
  const destinataire = client
    ? {
        nom: client.nom,
        lignes: [
          [client.adresseRue, client.adresseNumero].filter(Boolean).join(" "),
          client.adresseComplement ?? "",
          [client.npa, client.localite].filter(Boolean).join(" "),
          client.pays !== "CH" ? client.pays : "",
        ].filter(Boolean),
        reference: client.numeroGroupe,
      }
    : {
        nom: prospect?.nom ?? "Prospect",
        lignes: [
          prospect?.contact ? `À l'attention de ${prospect.contact}` : "",
          prospect?.localite ?? "",
        ].filter(Boolean),
        reference: null,
      };
  return { offre, entite: entite.nom, destinataire };
}
export type OffreImprimable = NonNullable<Awaited<ReturnType<typeof chargerOffrePourPdf>>>;
