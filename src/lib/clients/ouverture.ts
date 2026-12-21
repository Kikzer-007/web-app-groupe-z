import "server-only";
import { createHash } from "node:crypto";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { Prisma, transactionPour, type ContexteAcces } from "@/lib/db";
import {
  evaluerDoublons,
  saisieSuffisante,
  type CandidatDoublon,
  type FicheCandidate,
  type SaisieDoublons,
} from "./doublons";
import { normaliserIde } from "./ide";
import { signalerSocieteCreee } from "@/lib/regles/internes";
import { normaliserEmail, normaliserTexte } from "./normaliser";
import { SERVICES_PAR_ENTITE } from "./referentiels";
import { champsClient, type SaisieModification, type SaisieOuverture } from "./schema-ouverture";
import { messageProspect } from "@/lib/prospects/regles";

/**
 * Ouverture d'un client : recherche des doublons (SQL sous RLS) et création
 * transactionnelle de la fiche, de ses entités, de l'affectation du conseiller
 * et du consentement à signer.
 */

export async function rechercherDoublons(
  ctx: ContexteAcces,
  saisie: SaisieDoublons,
): Promise<CandidatDoublon[]> {
  const ide = saisie.ide ? normaliserIde(saisie.ide) : null;
  const propre: SaisieDoublons = { ...saisie, ide };
  if (!saisieSuffisante(propre)) {
    return [];
  }
  const conditions: Prisma.Sql[] = [];
  if (ide) {
    conditions.push(Prisma.sql`c.ide = ${ide}`);
  }
  if (propre.email) {
    conditions.push(Prisma.sql`lower(c.email) = ${normaliserEmail(propre.email)}`);
  }
  if (propre.type === "personne" && propre.nomFamille && propre.dateNaissance) {
    conditions.push(
      Prisma.sql`(app_normaliser(c.nom_famille) = ${normaliserTexte(propre.nomFamille)}
        AND c.date_naissance = ${propre.dateNaissance}::date)`,
    );
  }
  // Raisons sociales comparées sans espaces ni ponctuation : « S.A. » et « SA » se valent.
  const raison =
    propre.type === "societe"
      ? normaliserTexte(propre.raisonSociale ?? "").replace(/\s+/g, "")
      : "";
  const compacte = Prisma.sql`regexp_replace(app_normaliser(c.raison_sociale), '[^a-z0-9]+', '', 'g')`;
  if (raison.length >= 3) {
    conditions.push(Prisma.sql`${compacte} % ${raison}`);
  }
  if (conditions.length === 0) {
    return [];
  }
  const lignes = await transactionPour(ctx, (tx) =>
    tx.$queryRaw<FicheCandidate[]>(Prisma.sql`
      SELECT c.id, c.numero_groupe AS "numeroGroupe", c.nom, c.statut::text AS statut, c.ide, c.email,
             c.nom_famille AS "nomFamille", to_char(c.date_naissance, 'YYYY-MM-DD') AS "dateNaissance",
             c.raison_sociale AS "raisonSociale",
             ${raison ? Prisma.sql`similarity(${compacte}, ${raison})` : Prisma.sql`NULL::real`} AS "similariteRaisonSociale"
      FROM client c
      WHERE c.statut <> 'efface' AND c.id <> ${propre.exclureId ?? ""}
        AND (${Prisma.join(conditions, " OR ")})
      LIMIT 20`),
  );
  return evaluerDoublons(propre, lignes);
}

export function saisieDoublonsDepuis(
  saisie: SaisieModification,
  exclureId?: string,
): SaisieDoublons {
  return saisie.type === "personne"
    ? {
        type: "personne",
        email: saisie.email,
        nomFamille: saisie.nomFamille,
        dateNaissance: saisie.dateNaissance,
        exclureId,
      }
    : {
        type: "societe",
        ide: saisie.ide,
        email: saisie.email,
        raisonSociale: saisie.raisonSociale,
        exclureId,
      };
}

export type ResultatOuverture =
  | { ok: true; id: string; numeroGroupe: string }
  | { ok: false; erreur: string; doublons: CandidatDoublon[] };

const EMPREINTE = (texte: string) => createHash("sha256").update(texte, "utf8").digest("hex");

export async function ouvrirClient(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieOuverture,
): Promise<ResultatOuverture> {
  const doublons = await rechercherDoublons(utilisateur.contexte, saisieDoublonsDepuis(saisie));
  if (doublons.some((d) => d.bloquant)) {
    return {
      ok: false,
      erreur: "Une fiche porte déjà ce numéro IDE : ouvrez-la plutôt que d'en créer une seconde.",
      doublons,
    };
  }
  if (doublons.length > 0 && !saisie.motifDoublon) {
    return {
      ok: false,
      erreur: "Des fiches semblables existent : indiquez le motif de la création.",
      doublons,
    };
  }

  let resultat: { ok: true; id: string; numeroGroupe: string };
  try {
    resultat = await transactionPour(utilisateur.contexte, async (tx) => {
      // Un prospect converti reprend son numéro réservé s'il en a un (L5-6).
      const [numero] = saisie.prospectId
        ? await tx.$queryRaw<
            { numero: string }[]
          >`SELECT app_numero_ouverture(${saisie.prospectId}) AS numero`
        : await tx.$queryRaw<{ numero: string }[]>`SELECT app_prochain_numero_groupe() AS numero`;
      if (!numero) {
        throw new Error("Numéro groupe indisponible");
      }
      const entites = await tx.entite.findMany({ select: { id: true, code: true } });
      const idEntite = new Map(entites.map((e) => [e.code, e.id]));
      const texte = await tx.texteConsentement.findFirst({
        where: { code: "traitement_donnees", actif: true },
        orderBy: { version: "desc" },
        select: { id: true, contenu: true },
      });

      const client = await tx.client.create({
        data: {
          ...champsClient(saisie),
          numeroGroupe: numero.numero,
          statut: "prospect",
          creeParId: utilisateur.id,
          entites: {
            create: saisie.entites.map((e) => ({
              entiteId: idEntite.get(e.entite) ?? "",
              statut: "souhaite",
              services: e.services,
            })),
          },
          affectations: {
            create: saisie.entites
              .filter((e) => utilisateur.entites.includes(e.entite))
              .map((e) => ({
                utilisateurId: utilisateur.id,
                entiteId: idEntite.get(e.entite) ?? "",
                role: "conseiller_principal",
              })),
          },
          consentements: texte
            ? {
                create: {
                  texteId: texte.id,
                  statut: "a_signer",
                  empreinteTexte: EMPREINTE(texte.contenu),
                  enregistreParId: utilisateur.id,
                },
              }
            : undefined,
        },
        select: { id: true, numeroGroupe: true },
      });

      const services = saisie.entites
        .map((e) => {
          const libelles = SERVICES_PAR_ENTITE[e.entite]
            .filter((s) => e.services.includes(s.code))
            .map((s) => s.libelle);
          return `${e.entite} : ${libelles.length ? libelles.join(", ") : "à préciser"}`;
        })
        .join(" ; ");
      // createMany : n'écrit pas la ligne en retour, l'historique reste alimenté même
      // si son module est désactivé (lecture fermée en base, migration modules_lecture).
      await tx.activite.createMany({
        data: {
          clientId: client.id,
          type: "note",
          titre: "Ouverture du client",
          contenu: `Services souhaités — ${services}.${saisie.prospectId ? " Prospect converti." : ""}${saisie.motifDoublon ? ` Création malgré des fiches semblables : ${saisie.motifDoublon}` : ""}`,
          date: new Date(),
          auteurId: utilisateur.id,
        },
      });

      if (doublons.length > 0) {
        await tx.journalAudit.create({
          data: {
            acteurType: "utilisateur",
            utilisateurId: utilisateur.id,
            action: "creation",
            ressource: "client_doublon_assume",
            ressourceId: client.id,
            clientId: client.id,
            apres: {
              motif: saisie.motifDoublon ?? "",
              fiches: doublons.map((d) => ({
                id: d.id,
                numeroGroupe: d.numeroGroupe,
                raisons: d.raisons,
              })),
            },
            requeteId: utilisateur.contexte.requete?.requeteId,
            ip: utilisateur.contexte.requete?.ip,
            userAgent: utilisateur.contexte.requete?.userAgent,
          },
        });
      }
      // Conversion (étape 5.3) : le prospect devient « converti », ses opportunités passent au client.
      if (saisie.prospectId) {
        await tx.$queryRaw`SELECT app_convertir_prospect(${saisie.prospectId}, ${client.id})::text AS fait`;
      }
      return { ok: true as const, id: client.id, numeroGroupe: client.numeroGroupe };
    });
  } catch (erreur) {
    const message = saisie.prospectId ? messageProspect(erreur) : null;
    if (message) return { ok: false, erreur: message, doublons };
    throw erreur;
  }
  // Événement interne « société créée » (phase 3), hors de la transaction utilisateur :
  // le moteur de règles tourne sous son propre acteur et n'empêche jamais l'ouverture.
  if (saisie.type === "societe") {
    await signalerSocieteCreee(
      {
        id: resultat.id,
        raisonSociale: saisie.raisonSociale,
        formeJuridique: saisie.formeJuridique,
      },
      utilisateur.contexte.requete,
    );
  }
  return resultat;
}

/** Modification de l'identité et des coordonnées, avec le même contrôle des doublons. */
export async function modifierClient(
  utilisateur: UtilisateurConnecte,
  id: string,
  saisie: SaisieModification,
): Promise<ResultatOuverture> {
  const doublons = await rechercherDoublons(utilisateur.contexte, saisieDoublonsDepuis(saisie, id));
  if (doublons.some((d) => d.bloquant)) {
    return { ok: false, erreur: "Une autre fiche porte déjà ce numéro IDE.", doublons };
  }
  if (doublons.length > 0 && !saisie.motifDoublon) {
    return {
      ok: false,
      erreur: "Des fiches semblables existent : indiquez le motif de la modification.",
      doublons,
    };
  }
  return transactionPour(utilisateur.contexte, async (tx) => {
    const existant = await tx.client.findUnique({
      where: { id },
      select: { type: true, numeroGroupe: true, statut: true },
    });
    if (!existant || existant.statut === "efface") {
      return { ok: false, erreur: "Client introuvable.", doublons: [] };
    }
    if (existant.type !== saisie.type) {
      return { ok: false, erreur: "Le type d'un client ne se change pas.", doublons: [] };
    }
    await tx.client.update({ where: { id }, data: champsClient(saisie) });
    if (doublons.length > 0) {
      await tx.journalAudit.create({
        data: {
          acteurType: "utilisateur",
          utilisateurId: utilisateur.id,
          action: "modification",
          ressource: "client_doublon_assume",
          ressourceId: id,
          clientId: id,
          apres: {
            motif: saisie.motifDoublon ?? "",
            fiches: doublons.map((d) => ({
              id: d.id,
              numeroGroupe: d.numeroGroupe,
              raisons: d.raisons,
            })),
          },
          requeteId: utilisateur.contexte.requete?.requeteId,
          ip: utilisateur.contexte.requete?.ip,
          userAgent: utilisateur.contexte.requete?.userAgent,
        },
      });
    }
    return { ok: true, id, numeroGroupe: existant.numeroGroupe };
  });
}
