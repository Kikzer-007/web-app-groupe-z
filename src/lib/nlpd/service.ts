import "server-only";
import type { EffacementStatut } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { journaliserLecture } from "@/lib/audit";
import { dbPour, Prisma, transactionPour, type DbContextuel, type DbTransaction } from "@/lib/db";
import { nettoyerNom } from "@/lib/documents/regles";
import { stockageDocuments, type Stockage } from "@/lib/documents/stockage";
import { formaterDate } from "@/lib/format";
import { genererPdfExport } from "./pdf";
import {
  ficheAnonymisee,
  nomDocumentConserve,
  planifierEffacement,
  prochaineEcheance,
  statutApresEffacement,
  TABLES_EFFACEES,
  type Comptages,
  type LignePlan,
  type SaisieDuree,
  type SaisieEffacement,
} from "./regles";
import { creerZip, type EntreeZip } from "./zip";

/**
 * nLPD (Q18 : administrateur seulement). L'export et l'effacement s'exécutent
 * sous RLS avec les permissions `nlpd.exporter` / `nlpd.effacer`, qui ouvrent
 * au titulaire la lecture complète du client (`app_est_nlpd()`), toutes
 * entités et sensibilités comprises, le temps de l'opération ; chaque
 * opération est journalisée avec son motif.
 */

export type ResultatNlpd = { ok: true; id: string } | { ok: false; erreur: string };

/**
 * Client contextuel ou transaction : même API Prisma, même contexte RLS. Les
 * types générés diffèrent par leurs extensions ; on lit via la forme transaction.
 */
type Lecteur = DbContextuel | DbTransaction;
const lecteur = (db: Lecteur) => db as unknown as DbTransaction;

export async function rechercherClientParNumero(db: DbContextuel, numeroGroupe: string) {
  return db.client.findUnique({ where: { numeroGroupe }, select: { id: true } });
}

/** Toutes les données d'un client, pour l'export et l'aperçu d'effacement. */
export async function chargerDossierClient(db: Lecteur, clientId: string) {
  const client = await lecteur(db).client.findUnique({
    where: { id: clientId },
    include: {
      entites: { include: { entite: { select: { code: true, nom: true } } } },
      affectations: {
        include: {
          entite: { select: { code: true } },
          utilisateur: { select: { prenom: true, nom: true, email: true } },
        },
      },
      identifiantsExternes: { include: { entite: { select: { code: true } } } },
      liensSource: { include: { cible: { select: { numeroGroupe: true, nom: true } } } },
      liensCible: { include: { source: { select: { numeroGroupe: true, nom: true } } } },
      consentements: {
        include: {
          texte: { select: { code: true, version: true, titre: true } },
          enregistrePar: { select: { prenom: true, nom: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      activites: {
        include: {
          entite: { select: { code: true } },
          auteur: { select: { prenom: true, nom: true } },
        },
        orderBy: { date: "asc" },
      },
      taches: {
        include: {
          entite: { select: { code: true } },
          responsable: { select: { prenom: true, nom: true } },
          creePar: { select: { prenom: true, nom: true } },
          commentaires: {
            select: {
              texte: true,
              createdAt: true,
              auteur: { select: { prenom: true, nom: true } },
            },
            orderBy: { createdAt: "asc" },
          },
          // Contrôles qualité (FMS lot 5, étape 5.0).
          controles: {
            select: {
              resultat: true,
              commentaire: true,
              checklistLibelle: true,
              createdAt: true,
              controleur: { select: { prenom: true, nom: true } },
              points: {
                select: { libelle: true, reponse: true },
                orderBy: { ordre: "asc" },
              },
              // Anomalies (étape 5.1).
              anomalies: {
                select: {
                  gravite: true,
                  statut: true,
                  description: true,
                  createdAt: true,
                  cause: { select: { libelle: true } },
                },
                orderBy: { createdAt: "asc" },
              },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      documents: {
        include: {
          entite: { select: { code: true } },
          deposePar: { select: { prenom: true, nom: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      // Phase 3 : événements, règles déclenchées, opportunités, échéances, pièces, validation.
      evenements: {
        include: {
          entiteSource: { select: { code: true } },
          saisiPar: { select: { prenom: true, nom: true } },
        },
        orderBy: { survenuLe: "asc" },
      },
      declenchements: {
        include: {
          regle: { select: { code: true, libelle: true } },
          entiteCible: { select: { code: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      opportunites: {
        include: {
          entite: { select: { code: true } },
          responsable: { select: { prenom: true, nom: true } },
          // Offres et leurs lignes (FMS lot 5, étape 5.4).
          offres: {
            include: { lignes: { orderBy: { ordre: "asc" } } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      echeances: {
        include: {
          entite: { select: { code: true } },
          responsable: { select: { prenom: true, nom: true } },
          relances: { orderBy: { prevueLe: "asc" } },
        },
        orderBy: { date: "asc" },
      },
      // Prospect dont le client est issu (FMS lot 5, étape 5.3).
      prospectConverti: {
        select: {
          id: true,
          createdAt: true,
          convertiLe: true,
          recommandePar: true,
          notes: true,
          origine: { select: { libelle: true } },
        },
      },
      // Demandes clients (FMS lot 5, étape 5.2).
      demandesClient: {
        select: {
          objet: true,
          detail: true,
          canal: true,
          statut: true,
          recueLe: true,
          echeance: true,
          reponduLe: true,
          reponse: true,
          categorie: { select: { libelle: true } },
          entite: { select: { code: true } },
          responsable: { select: { prenom: true, nom: true } },
        },
        orderBy: { recueLe: "asc" },
      },
      demandesPiece: {
        include: {
          entite: { select: { code: true } },
          demandeePar: { select: { prenom: true, nom: true } },
        },
        orderBy: { demandeeLe: "asc" },
      },
      elementsValidation: {
        include: {
          entite: { select: { code: true } },
          traitePar: { select: { prenom: true, nom: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      ordresExternes: {
        include: {
          entite: { select: { code: true } },
          approuvePar: { select: { prenom: true, nom: true } },
        },
        orderBy: { approuveLe: "asc" },
      },
      // Dossier permanent (14.12.2026).
      donneesEntreprise: true,
      affiliations: { orderBy: { createdAt: "asc" } },
      piecesPermanentes: {
        include: { rubrique: { select: { code: true, libelle: true } } },
        orderBy: { createdAt: "asc" },
      },
      // Accès en ligne (14.12.2026) : identifiants et liens, jamais de mot de passe.
      acces: { orderBy: { createdAt: "asc" } },
      // Mandats (FMS lot 1).
      mandats: {
        include: {
          entite: { select: { code: true } },
          prestations: {
            include: { prestation: { select: { code: true, libelle: true } } },
            orderBy: { createdAt: "asc" },
          },
          membres: {
            include: { utilisateur: { select: { prenom: true, nom: true } } },
            orderBy: { createdAt: "asc" },
          },
          processus: { select: { id: true } },
          // Budgets (FMS lot 3, étape 3.0).
          budgets: {
            select: {
              annee: true,
              minutes: true,
              montant: true,
              tarifHoraire: true,
              remarque: true,
              prestation: { select: { code: true, libelle: true } },
            },
            orderBy: [{ annee: "asc" }, { createdAt: "asc" }],
          },
          // Dépassements de budget (FMS lot 3, étape 3.4).
          alertesBudget: {
            select: { annee: true, seuil: true, mesure: true, part: true, atteinteLe: true },
            orderBy: [{ annee: "asc" }, { atteinteLe: "asc" }],
          },
          // Honoraires facturés (FMS lot 3, étape 3.1).
          honoraires: {
            select: {
              dateFacture: true,
              periodeDu: true,
              periodeAu: true,
              montant: true,
              statut: true,
              numeroFacture: true,
              remarque: true,
              prestation: { select: { code: true, libelle: true } },
            },
            orderBy: [{ dateFacture: "asc" }, { createdAt: "asc" }],
          },
        },
        orderBy: { createdAt: "asc" },
      },
      // Heures saisies sur le client (FMS lot 2, étape 2.5).
      saisiesTemps: {
        select: {
          date: true,
          minutes: true,
          facturable: true,
          statut: true,
          commentaire: true,
          mandat: { select: { numero: true } },
          utilisateur: { select: { prenom: true, nom: true } },
        },
        orderBy: { date: "asc" },
      },
      // Contacts (FMS lot 1, étape 1.7), avec le nombre de leurs clients.
      contacts: {
        include: { contact: { include: { _count: { select: { clients: true } } } } },
        orderBy: { createdAt: "asc" },
      },
      effacements: { orderBy: { demandeLe: "desc" } },
      journal: {
        orderBy: { horodatage: "asc" },
        include: { utilisateur: { select: { prenom: true, nom: true, email: true } } },
      },
    },
  });
  return client;
}

export type DossierClient = NonNullable<Awaited<ReturnType<typeof chargerDossierClient>>>;

/** Comptages des tables liées (aperçu d'effacement et rapport). */
export function comptagesDossier(dossier: DossierClient): Comptages {
  return {
    activite: dossier.activites.length,
    tache_commentaire: dossier.taches.reduce((n, t) => n + t.commentaires.length, 0),
    tache: dossier.taches.length,
    controle: dossier.taches.reduce((n, t) => n + t.controles.length, 0),
    anomalie: dossier.taches.reduce(
      (n, t) => n + t.controles.reduce((m, c) => m + c.anomalies.length, 0),
      0,
    ),
    consentement: dossier.consentements.length,
    client_lien: dossier.liensSource.length + dossier.liensCible.length,
    identifiant_externe: dossier.identifiantsExternes.length,
    affectation: dossier.affectations.length,
    evenement_metier: dossier.evenements.length,
    declenchement_regle: dossier.declenchements.length,
    opportunite: dossier.opportunites.length,
    offre: dossier.opportunites.reduce((n, o) => n + o.offres.length, 0),
    offre_ligne: dossier.opportunites.reduce(
      (n, o) => n + o.offres.reduce((m, f) => m + f.lignes.length, 0),
      0,
    ),
    echeance: dossier.echeances.length,
    demande_client: dossier.demandesClient.length,
    prospect: dossier.prospectConverti ? 1 : 0,
    relance: dossier.echeances.reduce((n, e) => n + e.relances.length, 0),
    demande_piece: dossier.demandesPiece.length,
    element_validation: dossier.elementsValidation.length,
    ordre_externe: dossier.ordresExternes.length,
    donnees_entreprise: dossier.donneesEntreprise ? 1 : 0,
    affiliation_sociale: dossier.affiliations.length,
    piece_permanente: dossier.piecesPermanentes.length,
    acces: dossier.acces.length,
    mandat: dossier.mandats.length,
    mandat_prestation: dossier.mandats.reduce((n, m) => n + m.prestations.length, 0),
    mandat_membre: dossier.mandats.reduce((n, m) => n + m.membres.length, 0),
    processus: dossier.mandats.reduce((n, m) => n + m.processus.length, 0),
    budget_mandat: dossier.mandats.reduce((n, m) => n + m.budgets.length, 0),
    honoraire: dossier.mandats.reduce((n, m) => n + m.honoraires.length, 0),
    alerte_budget: dossier.mandats.reduce((n, m) => n + m.alertesBudget.length, 0),
    saisie_temps: dossier.saisiesTemps.length,
    contact_client: dossier.contacts.length,
    contact: dossier.contacts.filter((l) => l.contact._count.clients === 1).length,
    journal: dossier.journal.length,
  };
}

/**
 * Export nLPD : ZIP avec `client.json` (toutes les tables liées, journal
 * compris), `client.pdf` (lecture humaine) et les fichiers des documents.
 * Journalisé (`lecture`, ressource `nlpd_export`, motif).
 */
export async function exporterClient(
  utilisateur: UtilisateurConnecte,
  clientId: string,
  motif: string,
  stockage: Stockage = stockageDocuments(),
): Promise<{ ok: true; zip: Uint8Array; nomFichier: string } | { ok: false; erreur: string }> {
  const db = dbPour(utilisateur.contexte);
  const dossier = await chargerDossierClient(db, clientId);
  if (!dossier) {
    return { ok: false, erreur: "Client introuvable." };
  }
  const exporteLe = new Date();
  const entrees: EntreeZip[] = [];
  const fichiers: { id: string; chemin: string; present: boolean }[] = [];
  const nomsPris = new Set<string>();
  for (const document of dossier.documents) {
    if (document.supprimeLe) {
      continue;
    }
    const contenu = await stockage.lire(document.cleStockage);
    let chemin = `documents/${document.id.slice(0, 8)}-${nettoyerNom(document.nom)}`;
    while (nomsPris.has(chemin)) {
      chemin = `${chemin}_`;
    }
    nomsPris.add(chemin);
    fichiers.push({ id: document.id, chemin, present: contenu !== null });
    if (contenu) {
      entrees.push({ nom: chemin, contenu, modifieLe: document.createdAt });
    }
  }
  const json = {
    exporteLe: exporteLe.toISOString(),
    exportePar: utilisateur.email,
    motif,
    client: dossier,
    fichiers,
  };
  const pdf = await genererPdfExport(dossier, { exporteLe, exportePar: utilisateur.email, motif });
  entrees.unshift(
    {
      nom: "client.json",
      contenu: new TextEncoder().encode(JSON.stringify(json, null, 2)),
      modifieLe: exporteLe,
    },
    { nom: "client.pdf", contenu: new Uint8Array(pdf), modifieLe: exporteLe },
  );
  await journaliserLecture(utilisateur.contexte, {
    ressource: "nlpd_export",
    ressourceId: dossier.id,
    clientId: dossier.id,
    details: { motif, fichiers: fichiers.length, journal: dossier.journal.length },
  });
  return {
    ok: true,
    zip: creerZip(entrees, exporteLe),
    nomFichier: `export-nlpd-${dossier.numeroGroupe}-${exporteLe.toISOString().slice(0, 10)}.zip`,
  };
}

export async function chargerDurees(db: Lecteur) {
  return lecteur(db).dureeConservation.findMany({ orderBy: { categorie: "asc" } });
}

export async function modifierDuree(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieDuree,
): Promise<ResultatNlpd> {
  return transactionPour(utilisateur.contexte, async (tx) => {
    const ligne = await tx.dureeConservation.upsert({
      where: { categorie: saisie.categorie },
      update: {
        dureeMois: saisie.dureeMois,
        baseLegale: saisie.baseLegale,
        pointDepart: saisie.pointDepart,
      },
      create: saisie,
      select: { id: true },
    });
    return { ok: true, id: ligne.id };
  });
}

/** Aperçu de l'effacement : ce qui sera effacé, conservé (jusqu'à quand, base légale), pseudonymisé. */
export async function apercuEffacement(
  db: Lecteur,
  dossier: DossierClient,
  aujourdhui: Date = new Date(),
): Promise<LignePlan[]> {
  const durees = await chargerDurees(db);
  return planifierEffacement(
    {
      documents: dossier.documents,
      comptages: comptagesDossier(dossier),
      entites: dossier.entites.map((e) => ({ statut: e.statut, jusqua: e.jusqua })),
    },
    durees,
    aujourdhui,
  );
}

export type RapportEffacement = {
  statut: EffacementStatut;
  fiche: "anonymisee";
  tables: Record<string, number>;
  documentsEffaces: { id: string; categorie: string }[];
  documentsConserves: { id: string; categorie: string; jusquau: string; baseLegale: string }[];
  journalPseudonymise: number;
  fichiersNonSupprimes?: string[];
};

/**
 * Exécution de l'effacement, en une transaction : rapport créé, fiche
 * anonymisée, lignes liées supprimées, documents hors conservation supprimés
 * (fichiers effacés du stockage après validation), documents conservés
 * renommés sans identité, journal pseudonymisé en dernier (il contient aussi
 * les traces de cette transaction), tâche de purge pour l'administrateur si
 * une conservation court encore.
 */
export async function executerEffacement(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieEffacement,
  stockage: Stockage = stockageDocuments(),
  aujourdhui: Date = new Date(),
): Promise<ResultatNlpd> {
  const resultat = await transactionPour(
    utilisateur.contexte,
    async (tx) => {
      const dossier = await chargerDossierClient(tx, saisie.clientId);
      if (!dossier) {
        return { ok: false as const, erreur: "Client introuvable." };
      }
      if (dossier.statut === "efface") {
        return { ok: false as const, erreur: "Ce client est déjà effacé." };
      }
      const plan = await apercuEffacement(tx, dossier, aujourdhui);
      const statut = statutApresEffacement(plan);
      const effacement = await tx.effacementClient.create({
        data: {
          clientId: dossier.id,
          demandeParId: utilisateur.id,
          motif: saisie.motif,
          statut: "planifie",
        },
        select: { id: true },
      });

      // Lignes liées.
      const tables: Record<string, number> = {};
      // Heures saisies : détachées du client avant les tâches et les mandats,
      // gardées pour le temps de travail des collaborateurs, sans commentaire.
      tables["saisie_temps"] = (
        await tx.saisieTemps.updateMany({
          where: { clientId: dossier.id },
          data: {
            clientId: null,
            mandatId: null,
            tacheId: null,
            prestationId: null,
            commentaire: null,
            motifRefus: null,
            clientEfface: true,
          },
        })
      ).count;
      // Honoraires : pièces comptables (10 ans, art. 958f CO), détachés du
      // client (L3-7) ; la base retire aussi mandat, numéro et remarque.
      tables["honoraire"] = (
        await tx.honoraire.updateMany({
          where: { mandat: { clientId: dossier.id } },
          data: {
            mandatId: null,
            numeroFacture: null,
            remarque: null,
            cleImport: null,
            clientEfface: true,
          },
        })
      ).count;
      // Contrôles qualité (FMS lot 5) : gardés pour les statistiques, détachés
      // de la tâche et du mandat, sans commentaire.
      tables["anomalie"] = (
        await tx.anomalie.updateMany({
          where: { controle: { tache: { clientId: dossier.id } } },
          data: { description: null },
        })
      ).count;
      tables["controle"] = (
        await tx.controle.updateMany({
          where: { tache: { clientId: dossier.id } },
          data: { tacheId: null, mandatId: null, commentaire: null, clientEfface: true },
        })
      ).count;
      // Le prospect dont il est issu suit le client (plan § 9) : effacé, journal compris.
      tables["prospect"] = 0;
      if (dossier.prospectConverti) {
        await tx.$queryRaw`SELECT app_effacer_prospect(${dossier.prospectConverti.id}) AS lignes`;
        tables["prospect"] = 1;
      }
      tables["demande_client"] = (
        await tx.demandeClient.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["activite"] = (
        await tx.activite.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["tache_commentaire"] = (
        await tx.tacheCommentaire.deleteMany({ where: { tache: { clientId: dossier.id } } })
      ).count;
      tables["tache"] = (await tx.tache.deleteMany({ where: { clientId: dossier.id } })).count;
      tables["consentement"] = (
        await tx.consentement.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["client_lien"] = (
        await tx.clientLien.deleteMany({
          where: { OR: [{ clientSourceId: dossier.id }, { clientCibleId: dossier.id }] },
        })
      ).count;
      tables["identifiant_externe"] = (
        await tx.identifiantExterne.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["affectation"] = (
        await tx.affectation.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      // Phase 3 : les relances suivent leurs échéances, les déclenchements leurs événements ;
      // on les compte explicitement avant la suppression en cascade.
      tables["relance"] = (
        await tx.relance.deleteMany({ where: { echeance: { clientId: dossier.id } } })
      ).count;
      tables["echeance"] = (
        await tx.echeance.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["demande_piece"] = (
        await tx.demandePiece.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["element_validation"] = (
        await tx.elementValidation.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["ordre_externe"] = (
        await tx.ordreExterne.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      // Offres (étape 5.4) : effacées avec leurs opportunités ; leur journal
      // (sans colonne client) ne garde qu'une empreinte.
      const offres = dossier.opportunites.flatMap((o) => o.offres);
      tables["offre_ligne"] = offres.reduce((n, f) => n + f.lignes.length, 0);
      tables["offre"] = offres.length;
      tables["opportunite"] = (
        await tx.opportunite.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      await tx.$queryRaw`SELECT app_pseudonymiser_journal_offres(${dossier.opportunites.map((o) => o.id)}::text[]) AS lignes`;
      tables["declenchement_regle"] = (
        await tx.declenchementRegle.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["evenement_metier"] = (
        await tx.evenementMetier.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      // Accès en ligne : avant les assurances (un accès peut en référencer une).
      tables["acces"] = (await tx.acces.deleteMany({ where: { clientId: dossier.id } })).count;
      // Dossier permanent : avant les documents (une pièce peut en référencer un).
      tables["piece_permanente"] = (
        await tx.piecePermanente.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["affiliation_sociale"] = (
        await tx.affiliationSociale.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      tables["donnees_entreprise"] = (
        await tx.donneesEntreprise.deleteMany({ where: { clientId: dossier.id } })
      ).count;
      // Mandats (FMS lot 1) : budgets, prestations et équipe comptés avant la cascade.
      tables["alerte_budget"] = (
        await tx.alerteBudget.deleteMany({ where: { mandat: { clientId: dossier.id } } })
      ).count;
      tables["budget_mandat"] = (
        await tx.budgetMandat.deleteMany({ where: { mandat: { clientId: dossier.id } } })
      ).count;
      tables["mandat_prestation"] = (
        await tx.mandatPrestation.deleteMany({ where: { mandat: { clientId: dossier.id } } })
      ).count;
      tables["mandat_membre"] = (
        await tx.mandatMembre.deleteMany({ where: { mandat: { clientId: dossier.id } } })
      ).count;
      tables["processus"] = (
        await tx.processus.deleteMany({ where: { mandat: { clientId: dossier.id } } })
      ).count;
      tables["mandat"] = (await tx.mandat.deleteMany({ where: { clientId: dossier.id } })).count;
      // Contacts (étape 1.7) : la base efface le contact qui n'a plus de client
      // (trigger contact_client_orphelin) ; on compte ceux-là avant.
      tables["contact"] = await tx.contact.count({
        where: {
          clients: { some: { clientId: dossier.id }, every: { clientId: dossier.id } },
        },
      });
      tables["contact_client"] = (
        await tx.contactClient.deleteMany({ where: { clientId: dossier.id } })
      ).count;

      // Documents.
      const documentsEffaces: RapportEffacement["documentsEffaces"] = [];
      const documentsConserves: RapportEffacement["documentsConserves"] = [];
      const clesASupprimer: string[] = [];
      let indexConserve = 0;
      for (const ligne of plan) {
        if (ligne.type !== "document") {
          continue;
        }
        const document = dossier.documents.find((d) => d.id === ligne.id);
        if (!document) {
          continue;
        }
        if (ligne.decision === "efface") {
          await tx.document.delete({ where: { id: document.id } });
          clesASupprimer.push(document.cleStockage);
          documentsEffaces.push({ id: document.id, categorie: document.categorie });
        } else {
          await tx.document.update({
            where: { id: document.id },
            data: {
              nom: nomDocumentConserve(document.categorie, indexConserve++),
              conservationJusqua: ligne.jusquau,
            },
          });
          documentsConserves.push({
            id: document.id,
            categorie: document.categorie,
            jusquau: ligne.jusquau.toISOString().slice(0, 10),
            baseLegale: ligne.baseLegale,
          });
        }
      }

      // Fiche anonymisée ; les relations d'entité sont closes (fin de relation = aujourd'hui).
      await tx.client.update({
        where: { id: dossier.id },
        data: ficheAnonymisee(dossier.numeroGroupe),
      });
      await tx.clientEntite.updateMany({
        where: { clientId: dossier.id, statut: { not: "termine" } },
        data: { statut: "termine", jusqua: aujourdhui },
      });

      // Tâche de purge pour l'administrateur si une conservation court encore.
      const echeance = prochaineEcheance(plan);
      if (statut === "partiel" && echeance) {
        await tx.tache.create({
          data: {
            clientId: dossier.id,
            titre: `Purger les documents conservés du client ${dossier.numeroGroupe}`,
            description: `Effacement nLPD partiel du ${formaterDate(aujourdhui)} : ${documentsConserves.length} document(s) conservé(s) pour obligation légale. Première échéance le ${formaterDate(echeance)}.`,
            echeance,
            priorite: "normale",
            responsableId: utilisateur.id,
            creeParId: utilisateur.id,
          },
        });
      }

      // Journal pseudonymisé en dernier : il contient les lignes de cette transaction.
      const pseudonymiser = async () =>
        (
          await tx.$queryRaw<{ lignes: number }[]>(
            Prisma.sql`SELECT app_pseudonymiser_journal_client(${dossier.id}) AS lignes`,
          )
        )[0]?.lignes ?? 0;
      const lignes = await pseudonymiser();
      const rapport: RapportEffacement = {
        statut,
        fiche: "anonymisee",
        tables,
        documentsEffaces,
        documentsConserves,
        journalPseudonymise: lignes,
      };
      await tx.effacementClient.update({
        where: { id: effacement.id },
        data: {
          statut,
          executeLe: new Date(),
          rapport: rapport as unknown as Prisma.InputJsonValue,
        },
      });
      // La mise à jour du rapport a elle-même laissé une ligne : pseudonymisée à son tour.
      await pseudonymiser();
      return { ok: true as const, id: effacement.id, clesASupprimer };
    },
    { timeoutMs: 60_000 },
  );
  if (!resultat.ok) {
    return resultat;
  }
  // Fichiers supprimés après validation : une transaction annulée ne perd aucun fichier.
  const nonSupprimes: string[] = [];
  for (const cle of resultat.clesASupprimer) {
    try {
      await stockage.supprimer(cle);
    } catch {
      nonSupprimes.push(cle);
    }
  }
  if (nonSupprimes.length > 0) {
    const db = dbPour(utilisateur.contexte);
    const ligne = await db.effacementClient.findUnique({
      where: { id: resultat.id },
      select: { rapport: true },
    });
    const rapport = (ligne?.rapport ?? {}) as unknown as RapportEffacement;
    await db.effacementClient.update({
      where: { id: resultat.id },
      data: {
        rapport: {
          ...rapport,
          fichiersNonSupprimes: nonSupprimes,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }
  return { ok: true, id: resultat.id };
}

export async function chargerEffacements(db: DbContextuel) {
  return db.effacementClient.findMany({
    orderBy: { demandeLe: "desc" },
    take: 50,
    include: {
      client: { select: { id: true, numeroGroupe: true, nom: true, statut: true } },
      demandePar: { select: { prenom: true, nom: true } },
    },
  });
}

export { TABLES_EFFACEES };
