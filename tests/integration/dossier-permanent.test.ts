import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, transactionPour } from "@/lib/db";
import {
  chargerDossierPermanent,
  chargerRubriques,
  enregistrerAffiliation,
  enregistrerDonneesEntreprise,
  enregistrerPiece,
  enregistrerRubrique,
  supprimerAffiliation,
} from "@/lib/dossier/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Dossier permanent (évolution du 14.12.2026) sous RLS : données de la
 * fiduciaire, écriture réservée à `dossier.gerer` dans l'entité, liste des
 * rubriques tenue par la direction, journal d'audit.
 */

function connecte(
  u: { id: string; email: string },
  role: CodeRoleDepart,
  entites: EntiteCode[],
): UtilisateurConnecte {
  const permissions = permissionsEffectives({ actif: true, role, entites });
  return {
    id: u.id,
    email: u.email,
    prenom: "Test",
    nom: role,
    actif: true,
    roles: [role],
    entites,
    permissions,
    libellesRoles: [role],
    perimetres: {},
    superAdmin: false,
    methodeConnexion: "microsoft",
    doubleAuthentificationAConfigurer: false,
    permissionsSupplementaires: [],
    sessionId: "session-test",
    contexte: { type: "utilisateur", utilisateurId: u.id, roles: [role], entites, permissions },
  };
}

describe("dossier permanent", () => {
  let fiduciaire: UtilisateurConnecte;
  let courtier: UtilisateurConnecte;
  let direction: UtilisateurConnecte;
  let entites: Awaited<ReturnType<typeof insererReferentiels>>["entites"];
  let clientId: string;
  let autreClientId: string;
  let rubriqueId: string;

  async function creerClient(numero: string, nom: string) {
    const c = await migrator.client.create({
      data: {
        numeroGroupe: numero,
        type: "societe",
        nom,
        raisonSociale: nom,
        pays: "CH",
        langue: "fr",
        statut: "actif",
        entites: {
          create: [
            { entiteId: entites.fiduciaire.id, statut: "actif" },
            { entiteId: entites.courtage.id, statut: "actif" },
          ],
        },
      },
      select: { id: true },
    });
    return c.id;
  }

  async function creerDocument(client: string, nom: string) {
    const d = await migrator.document.create({
      data: {
        clientId: client,
        entiteId: entites.fiduciaire.id,
        nom,
        categorie: "contrat",
        mimeType: "application/pdf",
        taille: 10,
        sha256: "b".repeat(64),
        cleStockage: `clients/${client}/${nom}`,
        deposeParId: fiduciaire.id,
      },
      select: { id: true },
    });
    return d.id;
  }

  beforeAll(async () => {
    await viderTables();
    const referentiels = await insererReferentiels();
    entites = referentiels.entites;
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email.split("@")[0] ?? "",
          roles: { create: { roleId: referentiels.roles[role]!.id } },
          actif: true,
        },
      });
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    direction = connecte(await creer("direction@test.local", "direction"), "direction", [
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
    clientId = await creerClient("Z-000001", "Dossier SA");
    autreClientId = await creerClient("Z-000002", "Autre SA");
    const rubrique = await migrator.rubriquePermanente.create({
      data: { code: "statuts", libelle: "Statuts", categorieDocument: "contrat", ordre: 10 },
      select: { id: true },
    });
    rubriqueId = rubrique.id;
  });

  afterAll(async () => {
    await fermer();
  });

  it("la fiduciaire saisit numéros, affiliations et pièces, puis les relit", async () => {
    expect(
      await enregistrerDonneesEntreprise(fiduciaire, {
        clientId,
        numeroRc: "CH-550.0.000.001-1",
        communeTravail: "Lausanne",
      }),
    ).toMatchObject({ ok: true });
    expect(
      await enregistrerAffiliation(fiduciaire, {
        clientId,
        type: "laa",
        assureur: "Assureur Fictif",
        tauxEmploye: "1.25",
        tauxEmployeur: "0.5",
        placement: "externe",
      }),
    ).toMatchObject({ ok: true });
    const documentId = await creerDocument(clientId, "statuts.pdf");
    expect(
      await enregistrerPiece(fiduciaire, {
        clientId,
        rubriqueId,
        etat: "fournie",
        documentId,
      }),
    ).toMatchObject({ ok: true });

    const dossier = await chargerDossierPermanent(dbPour(fiduciaire.contexte), clientId);
    expect(dossier.donnees?.numeroRc).toBe("CH-550.0.000.001-1");
    expect(dossier.affiliations).toHaveLength(1);
    expect(dossier.affiliations[0]).toMatchObject({
      placement: "externe",
      tauxEmploye: "1.25",
      tauxEmployeur: "0.5",
    });
    expect(dossier.pieces[0]).toMatchObject({ statut: "fournie", document: { id: documentId } });
  });

  it("un document d'un autre client ne peut pas être rattaché", async () => {
    const etranger = await creerDocument(autreClientId, "autre.pdf");
    expect(
      await enregistrerPiece(fiduciaire, {
        clientId,
        rubriqueId,
        etat: "fournie",
        documentId: etranger,
      }),
    ).toEqual({ ok: false, erreur: "Document introuvable sur cette fiche." });
  });

  it("« à vérifier » efface la ligne de la pièce", async () => {
    await enregistrerPiece(fiduciaire, { clientId, rubriqueId, etat: "a_verifier" });
    expect(await migrator.piecePermanente.count({ where: { clientId } })).toBe(0);
  });

  it("le courtier ne voit rien du dossier et ne peut pas l'écrire, même en contournant le service", async () => {
    const dossier = await chargerDossierPermanent(dbPour(courtier.contexte), clientId);
    expect(dossier.donnees).toBeNull();
    expect(dossier.affiliations).toEqual([]);
    expect(
      await enregistrerAffiliation(courtier, {
        clientId,
        type: "laa",
        assureur: "X",
        placement: "groupe",
      }),
    ).toMatchObject({ ok: false });
    // Même avec la permission accordée à l'unité, la base refuse hors de l'entité.
    const avecPermission = {
      ...courtier,
      contexte: { ...courtier.contexte, permissions: [...courtier.permissions, "dossier.gerer"] },
    } as UtilisateurConnecte;
    await expect(
      transactionPour(avecPermission.contexte, (tx) =>
        tx.affiliationSociale.create({
          data: {
            clientId,
            entiteId: entites.fiduciaire.id,
            type: "laa",
            assureur: "Intrus",
            modifieParId: courtier.id,
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it("la direction lit le dossier mais ne l'écrit pas sans dossier.gerer", async () => {
    const dossier = await chargerDossierPermanent(dbPour(direction.contexte), clientId);
    expect(dossier.affiliations).toHaveLength(1);
    await expect(
      transactionPour(direction.contexte, (tx) =>
        tx.affiliationSociale.create({
          data: {
            clientId,
            entiteId: entites.fiduciaire.id,
            type: "laa",
            assureur: "Direction",
            modifieParId: direction.id,
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it("la direction tient la liste des rubriques, la fiduciaire non", async () => {
    expect(
      await enregistrerRubrique(direction, {
        libelle: "Bail commercial",
        categorieDocument: "contrat",
        ordre: 20,
        active: true,
      }),
    ).toMatchObject({ ok: true });
    expect(
      await enregistrerRubrique(direction, {
        libelle: "bail commercial",
        categorieDocument: "contrat",
        ordre: 30,
        active: true,
      }),
    ).toEqual({ ok: false, erreur: "Une rubrique porte déjà ce libellé." });
    const rubriques = await chargerRubriques(dbPour(fiduciaire.contexte));
    expect(rubriques.map((r) => r.code)).toEqual(["statuts", "bail_commercial"]);
    await expect(
      enregistrerRubrique(fiduciaire, {
        libelle: "Rubrique pirate",
        categorieDocument: "autre",
        ordre: 1,
        active: true,
      }),
    ).rejects.toThrow();
  });

  it("chaque écriture est journalisée, la suppression comprise", async () => {
    const affiliation = await migrator.affiliationSociale.findFirstOrThrow({
      where: { clientId },
      select: { id: true },
    });
    expect(await supprimerAffiliation(fiduciaire, { clientId, id: affiliation.id })).toMatchObject({
      ok: true,
    });
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "affiliation_sociale", ressourceId: affiliation.id },
      select: { action: true, utilisateurId: true, clientId: true },
      orderBy: { horodatage: "asc" },
    });
    expect(journal.map((j) => j.action)).toEqual(["creation", "suppression"]);
    expect(journal.every((j) => j.utilisateurId === fiduciaire.id)).toBe(true);
  });
});
