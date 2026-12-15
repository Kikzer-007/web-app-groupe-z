import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { CODES_ROLES_DEPART, type CodeRoleDepart } from "@/lib/authz/permissions";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS, lot 0, étape 0.4 : statut de super-administrateur et règles
 * d'attribution, vérifiés en base (un appel direct ne les contourne pas).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-super-admin" };

async function contexteDe(utilisateurId: string): Promise<ContexteAcces> {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
  );
  const { roles, entites, permissions, perimetres } = droitsDeFiche(fiche);
  return { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres };
}

describe("super-administrateur et règles d'attribution", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const ids: Partial<Record<CodeRoleDepart, string>> = {};
  let superAdmin: string;
  let second: string;

  const creer = async (email: string, roles: string[], options: { superAdmin?: boolean } = {}) =>
    (
      await migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email,
          actif: true,
          superAdmin: options.superAdmin ?? false,
          roles: { create: roles.map((code) => ({ roleId: ref.roles[code]!.id })) },
        },
      })
    ).id;

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    for (const code of CODES_ROLES_DEPART) {
      ids[code] = await creer(`${code}@super-admin.test`, [code]);
    }
    // Le rôle de migration (seed, script d'exploitation) peut poser le statut.
    superAdmin = await creer("super@super-admin.test", [], { superAdmin: true });
    second = await creer("second@super-admin.test", ["courtier"]);
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  const db = async (id: string) => dbPour(await contexteDe(id));

  describe("statut", () => {
    it("le rôle de l'application ne peut pas se donner le statut", async () => {
      const admin = await db(ids.administrateur!);
      await expect(
        admin.utilisateur.update({
          where: { id: ids.administrateur! },
          data: { superAdmin: true },
        }),
      ).rejects.toThrow();
      await expect(
        admin.utilisateur.create({
          data: { email: "pirate@super-admin.test", nom: "X", prenom: "Y", superAdmin: true },
        }),
      ).rejects.toThrow();
    });

    it("seul un super-administrateur le donne, avec un motif", async () => {
      const admin = await db(ids.administrateur!);
      await expect(
        admin.$executeRaw`SELECT app_definir_super_admin(${second}, true, 'Essai interdit')`,
      ).rejects.toThrow(/Réservé au super-administrateur/);
      const sa = await db(superAdmin);
      await expect(
        sa.$executeRaw`SELECT app_definir_super_admin(${second}, true, ' ')`,
      ).rejects.toThrow(/Motif obligatoire/);
      await sa.$executeRaw`SELECT app_definir_super_admin(${second}, true, 'Deuxième titulaire')`;
      const fiche = await migrator.utilisateur.findUniqueOrThrow({ where: { id: second } });
      expect(fiche).toMatchObject({ superAdmin: true, superAdminMotif: "Deuxième titulaire" });
      const trace = await migrator.journalAudit.findFirstOrThrow({
        where: { ressource: "utilisateur", ressourceId: second, utilisateurId: superAdmin },
        orderBy: { horodatage: "desc" },
      });
      expect(trace.action).toBe("modification");
    });

    it("le dernier super-administrateur ne peut ni perdre son statut ni être désactivé", async () => {
      const sa = await db(superAdmin);
      await sa.$executeRaw`SELECT app_definir_super_admin(${second}, false, 'Fin de l''essai')`;
      await expect(
        sa.$executeRaw`SELECT app_definir_super_admin(${superAdmin}, false, 'Je me retire')`,
      ).rejects.toThrow(/dernier super-administrateur/);
      // Même le rôle de migration ne le peut pas.
      await expect(
        migrator.utilisateur.update({ where: { id: superAdmin }, data: { actif: false } }),
      ).rejects.toThrow(/dernier super-administrateur/);
      await expect(
        migrator.utilisateur.update({ where: { id: superAdmin }, data: { superAdmin: false } }),
      ).rejects.toThrow(/dernier super-administrateur/);
    });
  });

  describe("ce que seul le super-administrateur peut faire", () => {
    it("créer un rôle, le modifier, activer un module", async () => {
      const admin = await db(ids.administrateur!);
      await expect(
        admin.role.create({ data: { code: "essai_admin", libelle: "Essai" } }),
      ).rejects.toThrow();
      expect(
        (
          await admin.role.updateMany({
            where: { code: "courtier" },
            data: { libelle: "Courtier modifié" },
          })
        ).count,
      ).toBe(0);
      expect(
        (await admin.module.updateMany({ where: { code: "pipeline" }, data: { actif: false } }))
          .count,
      ).toBe(0);

      const sa = await db(superAdmin);
      const role = await sa.role.create({ data: { code: "essai_super", libelle: "Essai" } });
      await sa.rolePermission.create({ data: { roleId: role.id, permission: "client.lire" } });
      expect(
        (await sa.module.updateMany({ where: { code: "pipeline" }, data: { actif: false } })).count,
      ).toBe(1);
      await sa.module.update({ where: { code: "pipeline" }, data: { actif: true } });
      // L'administration ne se désactive jamais.
      await expect(
        sa.module.update({ where: { code: "administration" }, data: { actif: false } }),
      ).rejects.toThrow();
    });

    it("le rôle Administrateur ne donne plus « Gérer les rôles »", async () => {
      const ctx = await contexteDe(ids.administrateur!);
      expect(ctx.type === "utilisateur" && ctx.permissions).not.toContain("role.gerer");
      const ctxSa = await contexteDe(superAdmin);
      expect(ctxSa.type === "utilisateur" && ctxSa.permissions).toContain("role.gerer");
      expect(await migrator.rolePermission.count({ where: { permission: "role.gerer" } })).toBe(0);
    });

    it("le super-administrateur ne lit pas les données clients par son statut", async () => {
      await migrator.client.create({
        data: { numeroGroupe: "Z-000201", type: "societe", nom: "Delta SA" },
      });
      expect(await (await db(superAdmin)).client.count()).toBe(0);
      expect(await (await db(ids.courtier!)).client.count()).toBe(1);
    });
  });

  describe("un administrateur, dans la limite de ses droits", () => {
    it("ne touche pas à la fiche ni aux attributions d'un super-administrateur", async () => {
      const admin = await db(ids.administrateur!);
      expect(
        (await admin.utilisateur.updateMany({ where: { id: superAdmin }, data: { actif: false } }))
          .count,
      ).toBe(0);
      await expect(
        admin.utilisateurRole.create({
          data: { utilisateurId: superAdmin, roleId: ref.roles["courtier"]!.id },
        }),
      ).rejects.toThrow();
      await expect(
        admin.permissionUtilisateur.create({
          data: {
            utilisateurId: superAdmin,
            permission: "audit.lire",
            effet: "restriction",
            motif: "Essai interdit",
          },
        }),
      ).rejects.toThrow();
    });

    it("attribue un rôle existant et une entité à un autre collaborateur", async () => {
      const admin = await db(ids.administrateur!);
      await admin.utilisateurRole.create({
        data: { utilisateurId: ids.informaticien!, roleId: ref.roles["back_office"]!.id },
      });
      await admin.utilisateurEntite.create({
        data: {
          utilisateurId: ids.informaticien!,
          entiteId: ref.entites.fiduciaire.id,
          motif: "Renfort fiduciaire",
        },
      });
    });

    it("n'accorde que les permissions qu'il détient, jamais une permission réservée", async () => {
      const admin = await db(ids.administrateur!);
      const octroi = (permission: string) =>
        admin.permissionUtilisateur.create({
          data: { utilisateurId: ids.courtier!, permission, motif: "Essai d'octroi" },
        });
      await expect(octroi("sensibilite.salaire.lire")).rejects.toThrow();
      await expect(octroi("role.gerer")).rejects.toThrow();
      const accorde = await octroi("regle.gerer");
      await admin.permissionUtilisateur.delete({ where: { id: accorde.id } });

      // Le super-administrateur accorde ce qu'il veut, sauf une permission réservée.
      const sa = await db(superAdmin);
      const ligne = await sa.permissionUtilisateur.create({
        data: {
          utilisateurId: ids.courtier!,
          permission: "sensibilite.salaire.lire",
          motif: "Remplacement",
        },
      });
      await sa.permissionUtilisateur.delete({ where: { id: ligne.id } });
      await expect(
        sa.permissionUtilisateur.create({
          data: { utilisateurId: ids.courtier!, permission: "role.gerer", motif: "Essai interdit" },
        }),
      ).rejects.toThrow();
    });

    it("restreint toujours, mais ne lève une restriction que sur une permission qu'il détient", async () => {
      const admin = await db(ids.administrateur!);
      const restriction = await admin.permissionUtilisateur.create({
        data: {
          utilisateurId: ids.courtier!,
          permission: "client.lire",
          effet: "restriction",
          motif: "Essai de restriction",
        },
      });
      expect(
        (await admin.permissionUtilisateur.deleteMany({ where: { id: restriction.id } })).count,
      ).toBe(0);
      expect(
        (
          await (
            await db(superAdmin)
          ).permissionUtilisateur.deleteMany({ where: { id: restriction.id } })
        ).count,
      ).toBe(1);
    });

    it("ne donne pas un périmètre plus large que le sien", async () => {
      const admin = await db(ids.administrateur!);
      const perimetre = (perimetre: "tout" | "clients_attribues") =>
        admin.utilisateurPerimetre.create({
          data: { utilisateurId: ids.courtier!, module: "clients", perimetre, motif: "Essai" },
        });
      // CHECK : « tout » n'est pas admis sur clients ; on vérifie avec l'administration.
      await expect(
        admin.utilisateurPerimetre.create({
          data: {
            utilisateurId: ids.courtier!,
            module: "administration",
            perimetre: "tout",
            motif: "Annuaire complet",
          },
        }),
      ).resolves.toBeTruthy();
      const restreint = await perimetre("clients_attribues");
      expect(
        (await admin.utilisateurPerimetre.deleteMany({ where: { id: restreint.id } })).count,
      ).toBe(1);

      // Un administrateur limité à « propre » sur clients ne donne pas plus.
      await migrator.utilisateurPerimetre.create({
        data: {
          utilisateurId: ids.administrateur!,
          module: "clients",
          perimetre: "propre",
          motif: "Essai de limite",
        },
      });
      // Droits relus, comme à la requête suivante.
      const adminLimite = await db(ids.administrateur!);
      await expect(
        adminLimite.utilisateurPerimetre.create({
          data: {
            utilisateurId: ids.courtier!,
            module: "clients",
            perimetre: "clients_attribues",
            motif: "Essai",
          },
        }),
      ).rejects.toThrow();
      // Ni ne retire un périmètre « propre » d'autrui, qui rendrait « entite ».
      const propre = await migrator.utilisateurPerimetre.create({
        data: {
          utilisateurId: ids.back_office!,
          module: "clients",
          perimetre: "propre",
          motif: "Essai",
        },
      });
      expect(
        (
          await (
            await db(ids.administrateur!)
          ).utilisateurPerimetre.deleteMany({
            where: { id: propre.id },
          })
        ).count,
      ).toBe(0);
      await migrator.utilisateurPerimetre.deleteMany({
        where: { utilisateurId: { in: [ids.administrateur!, ids.back_office!] } },
      });
    });
  });
});
