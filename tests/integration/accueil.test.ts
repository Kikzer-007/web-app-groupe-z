import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { chargerDerniersClients } from "@/lib/accueil/service";
import { journaliserLecture } from "@/lib/audit";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, Prisma } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 1, étape 9 : « Derniers clients consultés » tirés du journal, sous RLS.
 * Vérifie aussi qu'une requête SQL brute du client contextuel porte le contexte.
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

describe("accueil : derniers clients consultés", () => {
  let courtier: UtilisateurConnecte;
  let courtier2: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let clientA: string;
  let clientB: string;
  let clientFiduciaire: string;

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
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    courtier2 = connecte(await creer("courtier2@test.local", "courtier"), "courtier", ["courtage"]);
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    const creerClient = (numero: string, nom: string, entiteId: string) =>
      migrator.client.create({
        data: {
          numeroGroupe: numero,
          type: "societe",
          nom,
          statut: "actif",
          entites: { create: [{ entiteId, statut: "actif" }] },
        },
      });
    clientA = (await creerClient("Z-000001", "Alpha SA", entites.courtage.id)).id;
    clientB = (await creerClient("Z-000002", "Bêta Sàrl", entites.courtage.id)).id;
    clientFiduciaire = (await creerClient("Z-000003", "Gamma SA", entites.fiduciaire.id)).id;
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("liste les fiches lues par l'utilisateur, la plus récente d'abord, sans celles des autres", async () => {
    const lire = (u: UtilisateurConnecte, clientId: string) =>
      journaliserLecture(u.contexte, { ressource: "client", ressourceId: clientId, clientId });
    await lire(courtier, clientA);
    await new Promise((r) => setTimeout(r, 5));
    await lire(courtier, clientB);
    await new Promise((r) => setTimeout(r, 5));
    await lire(courtier, clientA);
    await lire(courtier2, clientB);
    await lire(fiduciaire, clientFiduciaire);

    const derniers = await chargerDerniersClients(dbPour(courtier.contexte), courtier.id);
    expect(derniers.map((c) => c.nom)).toEqual(["Alpha SA", "Bêta Sàrl"]);
    expect(derniers[0]?.entites.map((e) => e.entite.code)).toEqual(["courtage"]);

    // Le second courtier n'a lu que Bêta ; la fiduciaire ne voit pas les lectures des courtiers.
    expect(
      (await chargerDerniersClients(dbPour(courtier2.contexte), courtier2.id)).map((c) => c.nom),
    ).toEqual(["Bêta Sàrl"]);
    expect(
      (await chargerDerniersClients(dbPour(fiduciaire.contexte), fiduciaire.id)).map((c) => c.nom),
    ).toEqual(["Gamma SA"]);
    // Demander les lectures d'un autre utilisateur ne rend rien : RLS sur le journal.
    expect(await chargerDerniersClients(dbPour(fiduciaire.contexte), courtier.id)).toEqual([]);
  });

  it("une fiche effacée (nLPD) disparaît des derniers consultés", async () => {
    await migrator.client.update({ where: { id: clientB }, data: { statut: "efface" } });
    const derniers = await chargerDerniersClients(dbPour(courtier.contexte), courtier.id);
    expect(derniers.map((c) => c.nom)).toEqual(["Alpha SA"]);
    await migrator.client.update({ where: { id: clientB }, data: { statut: "actif" } });
  });

  it("une requête SQL brute du client contextuel porte le contexte RLS", async () => {
    const db = dbPour(courtier.contexte);
    const [ctx] = await db.$queryRaw<{ utilisateur: string; lignes: bigint }[]>(
      Prisma.sql`SELECT current_setting('app.utilisateur_id', true) AS utilisateur,
        (SELECT count(*) FROM journal_audit) AS lignes`,
    );
    expect(ctx?.utilisateur).toBe(courtier.id);
    // Trois lectures du courtier ; celles des autres utilisateurs restent invisibles.
    expect(Number(ctx?.lignes)).toBe(3);
    const [sans] = await prismaBase.$queryRaw<{ utilisateur: string | null }[]>(
      Prisma.sql`SELECT current_setting('app.utilisateur_id', true) AS utilisateur`,
    );
    expect(sans?.utilisateur ?? "").toBe("");
  });
});
