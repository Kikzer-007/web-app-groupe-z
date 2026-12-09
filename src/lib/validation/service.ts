import "server-only";
import type { StatutOrdre, TypeElementValidation } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { dbPour, Prisma, transactionPour, type ContexteAcces, type DbContextuel } from "@/lib/db";
import {
  adresseDepuisFiche,
  ageEnJours,
  chargeUtile,
  debiteurDepuisFiche,
  differences,
  LIBELLES_TYPE_ELEMENT,
  lireDonneesFormulaire,
  messageEchec,
  resumeElement,
  SYSTEME_PAR_TYPE,
  transitionOrdreAutorisee,
  validerDonneesElement,
  type ClientCharge,
  type FiltresFile,
  type FiltresOrdres,
  type MiseAJourOrdre,
  type SaisieTraitement,
} from "./regles";

/**
 * File de validation et ordres externes sous RLS (phase 3, étape 6).
 *
 * Les éléments sont des données de l'entité fiduciaire : proposés par le
 * moteur de règles (acteur système) ou saisis par un collaborateur, ils sont
 * validés, corrigés ou rejetés par un fiduciaire détenant `validation.traiter`.
 * Valider crée un ordre externe `en_attente` dont la charge utile est figée ;
 * Windmill (acteur de service) le prend en charge, le confirme ou le met en
 * échec, ce qui ramène l'élément dans la file. Les triggers journalisent tout.
 */

export type Resultat = { ok: true; id: string; message?: string } | { ok: false; erreur: string };

const json = (d: Record<string, unknown>) => d as Prisma.InputJsonObject;

const SELECTION_CLIENT = {
  id: true,
  nom: true,
  numeroGroupe: true,
  identifiantsExternes: { where: { systeme: "abacus" as const }, select: { identifiant: true } },
} satisfies Prisma.ClientSelect;

function clientCharge(c: {
  id: string;
  nom: string;
  numeroGroupe: string;
  identifiantsExternes: { identifiant: string }[];
}): ClientCharge {
  return {
    id: c.id,
    numeroGroupe: c.numeroGroupe,
    nom: c.nom,
    identifiantAbacus: c.identifiantsExternes[0]?.identifiant ?? null,
  };
}

// ---------------------------------------------------------------------------
// Lecture.
// ---------------------------------------------------------------------------

export type ElementListe = {
  id: string;
  type: TypeElementValidation;
  client: { id: string; nom: string; numeroGroupe: string };
  entite: { code: "courtage" | "fiduciaire" | "informatique" };
  origine: "regle" | "manuelle";
  statut: "a_traiter" | "valide" | "modifie" | "rejete";
  createdAt: Date;
  age: number;
  resume: string;
  /** Message du système maître quand l'élément est revenu dans la file après un échec. */
  echec: string | null;
};

export async function chargerFile(
  db: DbContextuel,
  filtres: Pick<FiltresFile, "statut" | "type" | "origine">,
  maintenant = new Date(),
): Promise<ElementListe[]> {
  const elements = await db.elementValidation.findMany({
    where: {
      statut: filtres.statut,
      ...(filtres.type ? { type: filtres.type } : {}),
      ...(filtres.origine ? { origine: filtres.origine } : {}),
      client: { statut: { not: "efface" } },
    },
    select: {
      id: true,
      type: true,
      origine: true,
      statut: true,
      donnees: true,
      donneesCorrigees: true,
      createdAt: true,
      client: { select: { id: true, nom: true, numeroGroupe: true } },
      entite: { select: { code: true } },
      ordre: { select: { statut: true, reponse: true } },
    },
    orderBy: [{ createdAt: "asc" }],
    take: 500,
  });
  return elements.map((e) => ({
    id: e.id,
    type: e.type,
    client: e.client,
    entite: e.entite,
    origine: e.origine,
    statut: e.statut,
    createdAt: e.createdAt,
    age: ageEnJours(e.createdAt, maintenant),
    resume: resumeElement(e.type, e.donneesCorrigees ?? e.donnees),
    echec:
      e.statut === "a_traiter" && e.ordre?.statut === "echec"
        ? messageEchec(e.ordre.reponse)
        : null,
  }));
}

const INCLUSION_ELEMENT = {
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  entite: { select: { code: true } },
  creePar: { select: { prenom: true, nom: true } },
  traitePar: { select: { prenom: true, nom: true } },
  declenchement: {
    select: {
      id: true,
      regle: { select: { code: true, libelle: true } },
      evenement: { select: { id: true, type: true, survenuLe: true, source: true } },
    },
  },
  ordre: {
    select: {
      id: true,
      statut: true,
      tentatives: true,
      reponse: true,
      approuveLe: true,
      confirmeLe: true,
      windmillJobId: true,
    },
  },
} satisfies Prisma.ElementValidationInclude;

export type ElementCharge = Prisma.ElementValidationGetPayload<{
  include: typeof INCLUSION_ELEMENT;
}>;

export async function chargerElement(db: DbContextuel, id: string): Promise<ElementCharge | null> {
  return db.elementValidation.findUnique({ where: { id }, include: INCLUSION_ELEMENT });
}

/** Éléments d'un client (fiche) : les propositions en attente et les derniers traités. */
export async function chargerElementsClient(db: DbContextuel, clientId: string) {
  return db.elementValidation.findMany({
    where: { clientId },
    select: {
      id: true,
      type: true,
      statut: true,
      origine: true,
      createdAt: true,
      donnees: true,
      donneesCorrigees: true,
      ordre: { select: { statut: true, reponse: true } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 20,
  });
}

// ---------------------------------------------------------------------------
// Création manuelle.
// ---------------------------------------------------------------------------

async function entiteFiduciaire(db: DbContextuel): Promise<string> {
  const e = await db.entite.findUnique({ where: { code: "fiduciaire" }, select: { id: true } });
  if (!e) throw new Error("Entité fiduciaire absente du référentiel");
  return e.id;
}

/** Saisie manuelle depuis l'écran de validation (pièce comptable, valeur de salaire). */
export async function creerElementManuel(
  utilisateur: UtilisateurConnecte,
  saisie: { clientNumero: string; type: TypeElementValidation },
  champs: Record<string, FormDataEntryValue>,
): Promise<Resultat> {
  const donnees = lireDonneesFormulaire(saisie.type, champs);
  if (!donnees.ok) {
    return { ok: false, erreur: donnees.message };
  }
  const db = dbPour(utilisateur.contexte);
  const client = await db.client.findFirst({
    where: { numeroGroupe: saisie.clientNumero, statut: { not: "efface" } },
    select: { id: true },
  });
  if (!client) {
    return { ok: false, erreur: `Client ${saisie.clientNumero} introuvable.` };
  }
  const element = await db.elementValidation.create({
    data: {
      type: saisie.type,
      clientId: client.id,
      entiteId: await entiteFiduciaire(db),
      origine: "manuelle",
      creeParId: utilisateur.id,
      donnees: json(donnees.donnees),
    },
    select: { id: true },
  });
  return {
    ok: true,
    id: element.id,
    message: `${LIBELLES_TYPE_ELEMENT[saisie.type]} ajoutée à la file de validation.`,
  };
}

/**
 * « Créer dans Abacus » depuis la fiche : propose une adresse (depuis les
 * coordonnées de la fiche) ou un débiteur (rattaché à l'identifiant Abacus
 * connu). Les données viennent de la base, jamais du formulaire.
 */
export async function proposerDepuisFiche(
  utilisateur: UtilisateurConnecte,
  clientId: string,
  type: "adresse_abacus" | "debiteur_abacus",
): Promise<Resultat> {
  const db = dbPour(utilisateur.contexte);
  const client = await db.client.findFirst({
    where: { id: clientId, statut: { not: "efface" } },
    select: {
      id: true,
      nom: true,
      adresseRue: true,
      adresseNumero: true,
      adresseComplement: true,
      npa: true,
      localite: true,
      pays: true,
      email: true,
      telephone: true,
      langue: true,
      identifiantsExternes: { where: { systeme: "abacus" }, select: { identifiant: true } },
      elementsValidation: {
        where: { type, statut: "a_traiter" },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!client) {
    return { ok: false, erreur: "Client introuvable." };
  }
  if (client.elementsValidation.length > 0) {
    return {
      ok: false,
      erreur: `Une proposition « ${LIBELLES_TYPE_ELEMENT[type]} » attend déjà dans la file de validation.`,
    };
  }
  let donnees: Record<string, unknown>;
  if (type === "adresse_abacus") {
    donnees = adresseDepuisFiche(client);
  } else {
    const numeroAdresse = client.identifiantsExternes[0]?.identifiant;
    if (!numeroAdresse) {
      return {
        ok: false,
        erreur: "Aucun identifiant Abacus sur la fiche : créez d'abord l'adresse.",
      };
    }
    donnees = debiteurDepuisFiche(client, numeroAdresse);
  }
  const controle = validerDonneesElement(type, donnees);
  if (!controle.ok) {
    return { ok: false, erreur: `Fiche incomplète pour Abacus : ${controle.message}` };
  }
  const element = await db.elementValidation.create({
    data: {
      type,
      clientId: client.id,
      entiteId: await entiteFiduciaire(db),
      origine: "manuelle",
      creeParId: utilisateur.id,
      donnees: json(controle.donnees),
    },
    select: { id: true },
  });
  return {
    ok: true,
    id: element.id,
    message: `${LIBELLES_TYPE_ELEMENT[type]} proposée : à valider dans la file de validation.`,
  };
}

// ---------------------------------------------------------------------------
// Traitement : valider, modifier, rejeter.
// ---------------------------------------------------------------------------

export async function traiterElement(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieTraitement,
  champs: Record<string, FormDataEntryValue>,
): Promise<Resultat> {
  return transactionPour(utilisateur.contexte, async (tx): Promise<Resultat> => {
    const element = await tx.elementValidation.findFirst({
      where: { id: saisie.elementId, statut: "a_traiter" },
      select: {
        id: true,
        type: true,
        origine: true,
        donnees: true,
        entiteId: true,
        client: { select: SELECTION_CLIENT },
      },
    });
    if (!element) {
      return { ok: false, erreur: "Élément introuvable ou déjà traité." };
    }
    const maintenant = new Date();
    if (saisie.action === "rejeter") {
      await tx.elementValidation.update({
        where: { id: element.id },
        data: {
          statut: "rejete",
          motif: saisie.motif ?? "",
          traiteParId: utilisateur.id,
          traiteLe: maintenant,
        },
      });
      return { ok: true, id: element.id, message: "Élément rejeté : aucun ordre n'est créé." };
    }

    // Valider : les données proposées, revalidées ; modifier : celles du formulaire.
    const proposees = validerDonneesElement(element.type, element.donnees);
    if (!proposees.ok) {
      return { ok: false, erreur: `Données proposées invalides : ${proposees.message}` };
    }
    let donnees: Record<string, unknown> = proposees.donnees;
    let diff: ReturnType<typeof differences> = [];
    if (saisie.action === "modifier") {
      const corrigees = lireDonneesFormulaire(element.type, champs);
      if (!corrigees.ok) {
        return { ok: false, erreur: corrigees.message };
      }
      diff = differences(proposees.donnees, corrigees.donnees);
      donnees = corrigees.donnees;
    }
    const modifie = diff.length > 0;
    const ordre = await tx.ordreExterne.create({
      data: {
        systeme: SYSTEME_PAR_TYPE[element.type],
        type: element.type,
        clientId: element.client.id,
        entiteId: element.entiteId,
        chargeUtile: json(
          chargeUtile(element, clientCharge(element.client), donnees) as unknown as Record<
            string,
            unknown
          >,
        ),
        approuveParId: utilisateur.id,
        approuveLe: maintenant,
        statut: "en_attente",
      },
      select: { id: true },
    });
    await tx.elementValidation.update({
      where: { id: element.id },
      data: {
        statut: modifie ? "modifie" : "valide",
        donneesCorrigees: modifie ? json(donnees) : undefined,
        traiteParId: utilisateur.id,
        traiteLe: maintenant,
        ordreExterneId: ordre.id,
      },
    });
    return {
      ok: true,
      id: element.id,
      message: modifie
        ? `Élément corrigé (${diff.length} champ${diff.length > 1 ? "s" : ""}) et validé : ordre Abacus en attente.`
        : "Élément validé : ordre Abacus en attente.",
    };
  });
}

// ---------------------------------------------------------------------------
// Ordres externes : consultation et retour de Windmill.
// ---------------------------------------------------------------------------

const INCLUSION_ORDRE = {
  client: { select: { id: true, nom: true, numeroGroupe: true } },
  entite: { select: { code: true } },
  approuvePar: { select: { prenom: true, nom: true } },
  elements: { select: { id: true, type: true, statut: true } },
} satisfies Prisma.OrdreExterneInclude;

export type OrdreCharge = Prisma.OrdreExterneGetPayload<{ include: typeof INCLUSION_ORDRE }>;

export async function chargerOrdres(
  db: DbContextuel,
  filtres: FiltresOrdres,
): Promise<OrdreCharge[]> {
  return db.ordreExterne.findMany({
    where: {
      ...(filtres.statut ? { statut: filtres.statut } : {}),
      ...(filtres.systeme ? { systeme: filtres.systeme } : {}),
    },
    include: INCLUSION_ORDRE,
    orderBy: [{ createdAt: "asc" }],
    take: filtres.limite,
  });
}

export type ResultatMiseAJour =
  | { ok: true; ordre: { id: string; statut: StatutOrdre; tentatives: number } }
  | { ok: false; erreur: "introuvable" }
  | { ok: false; erreur: "transition_interdite"; de: StatutOrdre };

/**
 * Retour du script Windmill sur un ordre : prise en charge (tentative),
 * confirmation (identifiant créé) ou échec (message). Un échec ramène
 * l'élément dans la file avec le message du système maître ; une correction
 * antérieure devient la nouvelle proposition.
 */
export async function mettreAJourOrdre(
  contexte: ContexteAcces,
  id: string,
  maj: MiseAJourOrdre,
): Promise<ResultatMiseAJour> {
  return transactionPour(contexte, async (tx): Promise<ResultatMiseAJour> => {
    const ordre = await tx.ordreExterne.findUnique({
      where: { id },
      select: { id: true, statut: true, tentatives: true },
    });
    if (!ordre) {
      return { ok: false, erreur: "introuvable" };
    }
    if (!transitionOrdreAutorisee(ordre.statut, maj.statut)) {
      return { ok: false, erreur: "transition_interdite", de: ordre.statut };
    }
    const maintenant = new Date();
    const commun = { windmillJobId: maj.windmillJobId ?? undefined };
    let miseAJour: { id: string; statut: StatutOrdre; tentatives: number };
    if (maj.statut === "pris_en_charge") {
      miseAJour = await tx.ordreExterne.update({
        where: { id },
        data: { ...commun, statut: "pris_en_charge", tentatives: { increment: 1 } },
        select: { id: true, statut: true, tentatives: true },
      });
    } else if (maj.statut === "confirme") {
      miseAJour = await tx.ordreExterne.update({
        where: { id },
        data: {
          ...commun,
          statut: "confirme",
          confirmeLe: maintenant,
          tentatives: ordre.statut === "en_attente" ? { increment: 1 } : undefined,
          reponse: json({ identifiant: maj.identifiant, ...(maj.details ?? {}) }),
        },
        select: { id: true, statut: true, tentatives: true },
      });
    } else {
      miseAJour = await tx.ordreExterne.update({
        where: { id },
        data: {
          ...commun,
          statut: "echec",
          tentatives: ordre.statut === "en_attente" ? { increment: 1 } : undefined,
          reponse: json({ message: maj.message, ...(maj.details ?? {}) }),
        },
        select: { id: true, statut: true, tentatives: true },
      });
      const elements = await tx.elementValidation.findMany({
        where: { ordreExterneId: id, statut: { in: ["valide", "modifie"] } },
        select: { id: true, donnees: true, donneesCorrigees: true },
      });
      for (const e of elements) {
        await tx.elementValidation.update({
          where: { id: e.id },
          data: {
            statut: "a_traiter",
            traiteParId: null,
            traiteLe: null,
            donnees: (e.donneesCorrigees ?? e.donnees) as Prisma.InputJsonValue,
            donneesCorrigees: Prisma.DbNull,
          },
        });
      }
    }
    return { ok: true, ordre: miseAJour };
  });
}
