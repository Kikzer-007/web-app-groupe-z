import "server-only";
import type { EntiteCode, OpportuniteStatut } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import {
  dbPour,
  transactionPour,
  type DbContextuel,
  type DbTransaction,
  type Prisma,
} from "@/lib/db";
import {
  etapesDe,
  libelleCommun,
  montantPondere,
  regrouperEtapes,
  type Etapes,
} from "@/lib/crm/regles";
import { nomCollaborateur } from "@/lib/format";
import { trouverDestinataire } from "@/lib/regles/executer";
import { signalerMandatFiduciaire } from "@/lib/regles/internes";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  ageEnJours,
  COLONNES_PIPELINE,
  libelleService,
  LIBELLES_STATUT_OPPORTUNITE,
  STATUTS_OPPORTUNITE,
  STATUTS_OUVERTS,
  transitionAutorisee,
  type CarteOpportunite,
  type Filtres,
  type SaisieChangementStatut,
  type SaisieOpportunite,
} from "./regles";

/**
 * Opportunités et pipeline (phase 3, étape 4), sous RLS : une opportunité est
 * une donnée de l'entité cible ; le collaborateur d'une autre entité qui l'a
 * recommandée peut la lire en base, mais l'application ne lui montre que le
 * statut (« Mes recommandations »). Les triggers journalisent chaque écriture.
 */

export type Resultat = { ok: true; id: string; message?: string } | { ok: false; erreur: string };

const INCLUSION = {
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  prospect: { select: { id: true, nom: true } },
  entite: { select: { code: true } },
  responsable: { select: { prenom: true, nom: true } },
  recommandePar: { select: { prenom: true, nom: true } },
  declenchement: { select: { regle: { select: { libelle: true } } } },
  motifPerteRef: { select: { libelle: true } },
} satisfies Prisma.OpportuniteInclude;

type OpportuniteChargee = Prisma.OpportuniteGetPayload<{ include: typeof INCLUSION }>;

function versCarte(o: OpportuniteChargee, maintenant: Date, etapes: Etapes = {}): CarteOpportunite {
  return {
    id: o.id,
    titre: o.titre,
    statut: o.statut,
    origine: o.origine,
    entite: o.entite.code,
    service: o.service,
    serviceLibelle: libelleService(o.entite.code, o.service),
    montantEstime: o.montantEstime === null ? null : Number(o.montantEstime),
    ageJours: ageEnJours(o.createdAt, maintenant),
    echeanceSuivi: o.echeanceSuivi?.toISOString().slice(0, 10) ?? null,
    titulaire: o.client
      ? {
          nom: o.client.nom,
          href: `/clients/${o.client.id}`,
          numero: o.client.numeroGroupe,
          prospectId: null,
        }
      : {
          // Prospect invisible (module fermé) : on garde la carte, sans nom.
          nom: o.prospect?.nom ?? "Prospect",
          href: o.prospectId ? `/prospects/${o.prospectId}` : "/prospects",
          numero: null,
          prospectId: o.prospectId,
        },
    responsable: nomCollaborateur(o.responsable),
    regle: o.declenchement?.regle.libelle ?? null,
    recommandePar: o.recommandeParId ? nomCollaborateur(o.recommandePar) : null,
    motifPerte: [o.motifPerteRef?.libelle, o.motifPerte].filter(Boolean).join(" — ") || null,
    probabilite: etapesDe(etapes, o.entite.code)[o.statut].probabilite,
  };
}

export type Pipeline = {
  colonnes: {
    statut: OpportuniteStatut;
    libelle: string;
    cartes: CarteOpportunite[];
    /** Montant pondéré de la colonne (étape 5.4). */
    pondere: number;
  }[];
  perdues: CarteOpportunite[];
  /** Libellé de chaque étape pour les entités affichées. */
  libelles: Record<OpportuniteStatut, string>;
  /** Montant pondéré des opportunités ouvertes. */
  pondereOuvert: number;
};

/**
 * Le pipeline des entités du collaborateur (ou de l'entité filtrée). Les
 * opportunités qu'il a seulement recommandées à une autre entité n'y figurent
 * pas : elles sont dans « Mes recommandations ».
 */
export async function chargerPipeline(
  db: DbContextuel,
  utilisateur: Pick<UtilisateurConnecte, "entites">,
  filtres: Filtres,
  maintenant = new Date(),
): Promise<Pipeline> {
  const entites = filtres.entite ? [filtres.entite] : utilisateur.entites;
  const lignes =
    entites.length === 0
      ? []
      : await db.opportunite.findMany({
          where: {
            entite: { code: { in: entites } },
            OR: [{ clientId: null }, { client: { statut: { not: "efface" } } }],
            ...(filtres.responsable ? { responsableId: filtres.responsable } : {}),
            ...(filtres.service ? { service: filtres.service } : {}),
            ...(filtres.origine ? { origine: filtres.origine } : {}),
          },
          include: INCLUSION,
          orderBy: [{ changeStatutLe: "desc" }],
        });
  const etapes = regrouperEtapes(
    (
      await db.etapePipeline.findMany({
        select: {
          statut: true,
          libelle: true,
          probabilite: true,
          entite: { select: { code: true } },
        },
      })
    ).map((l) => ({ ...l, entite: l.entite.code })),
  );
  const cartes = lignes.map((o) => versCarte(o, maintenant, etapes));
  const libelles = Object.fromEntries(
    STATUTS_OPPORTUNITE.map((s) => [s, libelleCommun(etapes, entites, s)]),
  ) as Record<OpportuniteStatut, string>;
  const pondere = (liste: readonly CarteOpportunite[]) =>
    liste.reduce((t, c) => t + montantPondere(c.montantEstime, c.probabilite), 0);
  const colonnes = COLONNES_PIPELINE.map((statut) => {
    const liste = cartes.filter((c) => c.statut === statut);
    return { statut, libelle: libelles[statut], cartes: liste, pondere: pondere(liste) };
  });
  return {
    colonnes,
    perdues: cartes.filter((c) => c.statut === "perdue"),
    libelles,
    pondereOuvert: pondere(cartes.filter((c) => STATUTS_OUVERTS.includes(c.statut))),
  };
}

export type Recommandation = {
  id: string;
  client: string;
  entite: CarteOpportunite["entite"];
  statut: OpportuniteStatut;
  creeLe: Date;
};

/** Ce que le recommandant voit de ses recommandations : client, entité, statut, date. Rien d'autre. */
export async function chargerMesRecommandations(
  db: DbContextuel,
  utilisateurId: string,
): Promise<Recommandation[]> {
  const lignes = await db.opportunite.findMany({
    where: { recommandeParId: utilisateurId, origine: "recommandation" },
    select: {
      id: true,
      statut: true,
      createdAt: true,
      client: { select: { nom: true } },
      prospect: { select: { nom: true } },
      entite: { select: { code: true } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });
  return lignes.map((o) => ({
    id: o.id,
    client: o.client?.nom ?? o.prospect?.nom ?? "Prospect",
    entite: o.entite.code,
    statut: o.statut,
    creeLe: o.createdAt,
  }));
}

/**
 * Création manuelle (entité du collaborateur) ou recommandation interne (autre
 * entité : le responsable est trouvé comme pour une règle, affectation puis
 * responsable par défaut, sous l'acteur système, car le recommandant ne voit
 * pas les affectations de l'autre entité).
 */
export async function creerOpportunite(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieOpportunite,
): Promise<Resultat> {
  const db = dbPour(utilisateur.contexte);
  const client = await db.client.findFirst({
    where: { numeroGroupe: saisie.clientNumero, statut: { not: "efface" } },
    select: { id: true },
  });
  if (!client) {
    return { ok: false, erreur: `Client ${saisie.clientNumero} introuvable.` };
  }
  const entite = await db.entite.findUnique({
    where: { code: saisie.entite },
    select: { id: true },
  });
  if (!entite) {
    return { ok: false, erreur: "Entité inconnue." };
  }
  const commun = {
    clientId: client.id,
    entiteId: entite.id,
    service: saisie.service,
    titre: saisie.titre,
    description: saisie.description ?? null,
    montantEstime: saisie.montantEstime ?? null,
    echeanceSuivi: saisie.echeanceSuivi ?? null,
  };

  if (utilisateur.entites.includes(saisie.entite)) {
    const responsableId = saisie.responsableId ?? utilisateur.id;
    const responsable = await db.utilisateur.findFirst({
      where: { id: responsableId, actif: true },
      select: { id: true },
    });
    if (!responsable) {
      return { ok: false, erreur: "Responsable introuvable." };
    }
    const cree = await db.opportunite.create({
      data: { ...commun, origine: "manuelle", responsableId: responsable.id },
      select: { id: true },
    });
    return { ok: true, id: cree.id, message: "Opportunité créée." };
  }

  const destinataire = await transactionPour(
    { type: "systeme", libelle: "recommandation", requete: utilisateur.contexte.requete },
    (tx) => trouverDestinataire(tx, client.id, entite.id),
  );
  if (!destinataire) {
    return {
      ok: false,
      erreur: `Aucun destinataire chez ${saisie.entite} : ni affectation du client, ni responsable par défaut.`,
    };
  }
  const cree = await db.opportunite.create({
    data: {
      ...commun,
      origine: "recommandation",
      recommandeParId: utilisateur.id,
      responsableId: destinataire.utilisateurId,
    },
    select: { id: true },
  });
  return { ok: true, id: cree.id, message: "Recommandation transmise." };
}

/**
 * Changement de statut selon les transitions autorisées. `perdue` exige un
 * motif ; `signee` avec `ajouterService` ajoute le service au lien
 * client-entité (créé « actif » s'il n'existe pas), ce qui demande
 * `client.ecrire` (RLS client_entite). Une relation fiduciaire qui devient
 * active émet l'événement interne « nouveau mandat fiduciaire » (règle
 * fiduciaire → informatique), après la transaction.
 */
export async function changerStatutOpportunite(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieChangementStatut,
): Promise<Resultat> {
  let mandat: { clientId: string; services: string[]; depuis: Date | null } | null = null;
  const resultat = await transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const o = await tx.opportunite.findUnique({
      where: { id: saisie.opportuniteId },
      select: {
        id: true,
        statut: true,
        clientId: true,
        prospectId: true,
        entiteId: true,
        service: true,
        entite: { select: { code: true } },
      },
    });
    if (!o) {
      return { ok: false, erreur: "Opportunité introuvable." };
    }
    if (o.prospectId && saisie.statut === "signee") {
      return {
        ok: false,
        erreur: "Ouvrez d'abord le client : une opportunité signée porte un client.",
      };
    }
    if (!transitionAutorisee(o.statut, saisie.statut)) {
      return {
        ok: false,
        erreur: `Passage de « ${LIBELLES_STATUT_OPPORTUNITE[o.statut]} » à « ${LIBELLES_STATUT_OPPORTUNITE[saisie.statut]} » impossible.`,
      };
    }
    await tx.opportunite.update({
      where: { id: o.id },
      data: {
        statut: saisie.statut,
        changeStatutLe: new Date(),
        motifPerte: saisie.statut === "perdue" ? (saisie.motifPerte ?? null) : null,
        motifPerteId: saisie.statut === "perdue" ? (saisie.motifPerteId ?? null) : null,
      },
    });
    let message = `Opportunité « ${LIBELLES_STATUT_OPPORTUNITE[saisie.statut].toLowerCase()} ».`;
    if (saisie.statut === "signee" && saisie.ajouterService && o.clientId) {
      const ajout = await ajouterServiceClient(tx, utilisateur, { ...o, clientId: o.clientId });
      message += ajout.message;
      mandat = ajout.mandat;
    }
    return { ok: true, id: o.id, message };
  });
  if (mandat) {
    const m: { clientId: string; services: string[]; depuis: Date | null } = mandat;
    await signalerMandatFiduciaire(m.clientId, m, utilisateur.contexte.requete);
  }
  return resultat;
}

/**
 * Signature : le service de l'opportunité rejoint la fiche du client, l'entité
 * devient active. Pour un nouveau client fiduciaire, l'événement « mandat
 * fiduciaire nouveau » est à émettre après la transaction (renvoyé).
 * Partagé par le pipeline et l'acceptation d'une offre (étape 5.4).
 */
export async function ajouterServiceClient(
  tx: DbTransaction,
  utilisateur: UtilisateurConnecte,
  o: { clientId: string; entiteId: string; service: string; entite: { code: EntiteCode } },
): Promise<{
  message: string;
  mandat: { clientId: string; services: string[]; depuis: Date | null } | null;
}> {
  if (!utilisateur.permissions.includes("client.ecrire")) {
    return {
      message: " Le service n'a pas été ajouté : droit client.ecrire requis.",
      mandat: null,
    };
  }
  const lien = await tx.clientEntite.findUnique({
    where: { clientId_entiteId: { clientId: o.clientId, entiteId: o.entiteId } },
    select: { id: true, services: true, statut: true },
  });
  const services = lien
    ? lien.services.includes(o.service)
      ? lien.services
      : [...lien.services, o.service]
    : [o.service];
  const devientActif = !lien || lien.statut !== "actif";
  const depuis = devientActif ? aujourdhuiUtc() : null;
  if (lien) {
    await tx.clientEntite.update({
      where: { id: lien.id },
      data: { services, statut: "actif", depuis: devientActif ? depuis : undefined, jusqua: null },
    });
  } else {
    await tx.clientEntite.create({
      data: { clientId: o.clientId, entiteId: o.entiteId, statut: "actif", services, depuis },
    });
  }
  return {
    message: " Service ajouté à la fiche du client.",
    mandat:
      devientActif && o.entite.code === "fiduciaire"
        ? { clientId: o.clientId, services, depuis }
        : null,
  };
}
