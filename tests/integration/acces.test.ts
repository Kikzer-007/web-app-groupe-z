import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, transactionPour } from "@/lib/db";
import {
  chargerAccesClient,
  chargerAccesGroupe,
  enregistrerAcces,
  entitesGerablesPour,
  supprimerAcces,
} from "@/lib/acces/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Accès en ligne (évolution du 14.12.2026) sous RLS : un accès client est
 * écrit par le responsable du mandat (conseiller principal) ou par la
 * direction (`acces.gerer`), lu par l'entité ; les accès du groupe sont
 * réservés à `acces.interne`. Aucun mot de passe n'est stocké.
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

const LIEN_COFFRE =
  "https://vault.bitwarden.eu/#/vault?itemId=11111111-1111-4111-8111-111111111111";

describe("accès en ligne", () => {
  let responsable: UtilisateurConnecte;
  let collegue: UtilisateurConnecte;
  let courtier: UtilisateurConnecte;
  let direction: UtilisateurConnecte;
  let administrateur: UtilisateurConnecte;
  let clientId: string;
  let affiliationId: string;

  beforeAll(async () => {
    await viderTables();
    const { entites, roles } = await insererReferentiels();
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email.split("@")[0] ?? "",
          roles: { create: { roleId: roles[role]!.id } },
          actif: true,
        },
      });
    responsable = connecte(await creer("responsable@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    collegue = connecte(await creer("collegue@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    direction = connecte(await creer("direction@test.local", "direction"), "direction", [
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
    administrateur = connecte(
      await creer("admin@test.local", "administrateur"),
      "administrateur",
      [],
    );
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Accès SA",
        raisonSociale: "Accès SA",
        pays: "CH",
        langue: "fr",
        statut: "actif",
        entites: {
          create: [
            { entiteId: entites.fiduciaire.id, statut: "actif" },
            { entiteId: entites.courtage.id, statut: "actif" },
          ],
        },
        affectations: {
          create: [
            {
              utilisateurId: responsable.id,
              entiteId: entites.fiduciaire.id,
              role: "conseiller_principal",
            },
            { utilisateurId: collegue.id, entiteId: entites.fiduciaire.id, role: "conseiller" },
          ],
        },
      },
      select: { id: true },
    });
    clientId = client.id;
    affiliationId = (
      await migrator.affiliationSociale.create({
        data: {
          clientId,
          entiteId: entites.fiduciaire.id,
          type: "laa",
          assureur: "Assureur fictif",
          modifieParId: responsable.id,
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    await fermer();
  });

  it("le responsable du mandat ajoute un accès lié à une assurance, l'entité le relit", async () => {
    expect(await entitesGerablesPour(responsable, clientId)).toEqual(["fiduciaire"]);
    expect(
      await enregistrerAcces(responsable, {
        clientId,
        entite: "fiduciaire",
        categorie: "assurance",
        libelle: "Portail LAA",
        identifiant: "laa-0001",
        urlSite: "https://www.example.com/laa",
        urlCoffre: LIEN_COFFRE,
        affiliationId,
      }),
    ).toMatchObject({ ok: true });
    const lus = await chargerAccesClient(dbPour(collegue.contexte), clientId);
    expect(lus).toHaveLength(1);
    expect(lus[0]).toMatchObject({
      libelle: "Portail LAA",
      identifiant: "laa-0001",
      urlCoffre: LIEN_COFFRE,
      affiliation: { id: affiliationId },
    });
  });

  it("un collègue de l'entité qui n'est pas responsable ne peut rien modifier", async () => {
    expect(await entitesGerablesPour(collegue, clientId)).toEqual([]);
    expect(
      await enregistrerAcces(collegue, {
        clientId,
        entite: "fiduciaire",
        categorie: "banque",
        libelle: "e-banking",
      }),
    ).toMatchObject({ ok: false });
    // La base refuse aussi, même en contournant le service.
    const acces = await migrator.acces.findFirstOrThrow({
      where: { clientId },
      select: { id: true },
    });
    expect(await supprimerAcces(collegue, { id: acces.id, clientId })).toMatchObject({ ok: false });
    await expect(
      transactionPour(collegue.contexte, (tx) =>
        tx.acces.create({
          data: {
            clientId,
            entiteId: null,
            categorie: "autre",
            libelle: "Forcé",
            modifieParId: collegue.id,
          },
        }),
      ),
    ).rejects.toThrow();
    expect(await migrator.acces.count({ where: { clientId } })).toBe(1);
  });

  it("une autre entité ne voit pas les accès de la fiduciaire", async () => {
    expect(await chargerAccesClient(dbPour(courtier.contexte), clientId)).toEqual([]);
  });

  it("la direction gère les accès de tous les clients de ses entités", async () => {
    expect(await entitesGerablesPour(direction, clientId)).toEqual([
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
    expect(
      await enregistrerAcces(direction, {
        clientId,
        entite: "fiduciaire",
        categorie: "impots",
        libelle: "Portail fiscal",
        identifiant: "ID-42",
      }),
    ).toMatchObject({ ok: true });
  });

  it("les accès du groupe sont réservés à acces.interne", async () => {
    expect(
      await enregistrerAcces(administrateur, {
        categorie: "logiciel",
        libelle: "Logiciel interne",
        identifiant: "admin",
        urlCoffre: LIEN_COFFRE,
      }),
    ).toMatchObject({ ok: true });
    expect(await chargerAccesGroupe(dbPour(administrateur.contexte))).toHaveLength(1);
    expect(await chargerAccesGroupe(dbPour(direction.contexte))).toEqual([]);
    expect(await chargerAccesGroupe(dbPour(responsable.contexte))).toEqual([]);
  });

  it("la base refuse un lien de coffre en http ou un lien de site non web", async () => {
    for (const valeurs of [
      { urlCoffre: "http://vault.bitwarden.eu/x" },
      { urlSite: "javascript:alert(1)" },
    ]) {
      await expect(
        migrator.acces.create({
          data: {
            categorie: "autre",
            libelle: "Test",
            modifieParId: administrateur.id,
            ...valeurs,
          },
        }),
      ).rejects.toThrow();
    }
  });

  it("chaque écriture est journalisée, la suppression comprise", async () => {
    const acces = await migrator.acces.findFirstOrThrow({
      where: { clientId, libelle: "Portail LAA" },
      select: { id: true },
    });
    expect(await supprimerAcces(responsable, { id: acces.id, clientId })).toMatchObject({
      ok: true,
    });
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "acces", ressourceId: acces.id },
      select: { action: true, utilisateurId: true },
      orderBy: { horodatage: "asc" },
    });
    expect(journal.map((j) => j.action)).toEqual(["creation", "suppression"]);
    expect(journal.every((j) => j.utilisateurId === responsable.id)).toBe(true);
  });
});
