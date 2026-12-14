import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogueAJour, ecartCatalogue } from "@/lib/authz/catalogue";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Catalogue des modules et permissions (FMS, lot 0, étape 0.1) : la base,
 * alimentée par les migrations, reflète exactement le code ; tout contexte le
 * lit, personne ne l'écrit hors migration ; les permissions individuelles ne
 * peuvent référencer qu'une permission du catalogue.
 */
describe("catalogue des accès en base", () => {
  let contexte: ContexteAcces;
  let utilisateurId: string;

  beforeAll(async () => {
    await viderTables();
    const { roles } = await insererReferentiels();
    const u = await migrator.utilisateur.create({
      data: {
        email: "admin@test.local",
        nom: "Test",
        prenom: "Admin",
        roles: { create: { roleId: roles["administrateur"]!.id } },
        actif: true,
      },
    });
    utilisateurId = u.id;
    const permissions = permissionsEffectives({ actif: true, role: "administrateur", entites: [] });
    contexte = {
      type: "utilisateur",
      utilisateurId: u.id,
      roles: ["administrateur"],
      entites: [],
      permissions,
    };
  });

  afterAll(async () => {
    await fermer();
  });

  it("reflète exactement le catalogue du code (sinon : npm run acces:catalogue-sql)", async () => {
    const db = dbPour(contexte);
    const [modules, permissions] = await Promise.all([
      db.module.findMany({
        select: { code: true, libelle: true, description: true, ordre: true, systeme: true },
      }),
      db.permissionCatalogue.findMany({
        select: {
          code: true,
          module: true,
          action: true,
          libelle: true,
          sensible: true,
          attribuableIndividuellement: true,
          reserveeSuperAdmin: true,
        },
      }),
    ]);
    const ecart = ecartCatalogue({
      modules,
      permissions: permissions as Parameters<typeof ecartCatalogue>[0]["permissions"],
    });
    expect(ecart).toEqual({
      modulesManquants: [],
      modulesDifferents: [],
      modulesObsoletes: [],
      permissionsManquantes: [],
      permissionsDifferentes: [],
      permissionsObsoletes: [],
    });
    expect(catalogueAJour(ecart)).toBe(true);
  });

  it("refuse toute écriture du catalogue à un utilisateur, même administrateur", async () => {
    const resultat = await transactionPour(contexte, (tx) =>
      tx.module.updateMany({ where: { code: "clients" }, data: { actif: false } }),
    );
    expect(resultat.count).toBe(0);
    await expect(
      transactionPour(contexte, (tx) =>
        tx.permissionCatalogue.create({
          data: { code: "pirate.tout", module: "clients", action: "administrer", libelle: "x" },
        }),
      ),
    ).rejects.toThrow();
    expect(await migrator.module.findUniqueOrThrow({ where: { code: "clients" } })).toMatchObject({
      actif: true,
    });
  });

  it("refuse une permission individuelle inconnue du catalogue", async () => {
    // Contexte système : la RLS laisse passer, seule la clé étrangère décide.
    const systeme: ContexteAcces = { type: "systeme", libelle: "test catalogue" };
    await expect(
      transactionPour(systeme, (tx) =>
        tx.permissionUtilisateur.create({
          data: { utilisateurId, permission: "inconnue.lire", motif: "Test du catalogue" },
        }),
      ),
    ).rejects.toThrow(/foreign key|permission_utilisateur_permission_fkey/i);
    await expect(
      transactionPour(systeme, (tx) =>
        tx.permissionUtilisateur.create({
          data: { utilisateurId, permission: "regle.lire", motif: "Test du catalogue" },
        }),
      ),
    ).resolves.toMatchObject({ permission: "regle.lire" });
  });

  it("garde le module système toujours actif", async () => {
    await expect(
      migrator.module.update({ where: { code: "administration" }, data: { actif: false } }),
    ).rejects.toThrow();
  });

  it("journalise une modification du catalogue avec son code", async () => {
    await migrator.module.update({ where: { code: "nlpd" }, data: { actif: false } });
    await migrator.module.update({ where: { code: "nlpd" }, data: { actif: true } });
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "module", ressourceId: "nlpd" },
      select: { action: true },
    });
    expect(journal.map((j) => j.action)).toEqual(["modification", "modification"]);
  });
});
