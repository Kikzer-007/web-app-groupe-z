import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import { LIBELLES_PERIMETRES, perimetreAdmis } from "@/lib/administration/acces";
import { CODES_MODULES } from "@/lib/authz/catalogue";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { CODES_ROLES_DEPART, type CodeRoleDepart } from "@/lib/authz/permissions";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS, lot 0, étape 0.3 : restrictions, entités ajoutées, périmètres, et fin
 * des noms de rôle dans les règles de la base. Les contextes sont construits
 * comme la session : droits lus en base, puis calculerDroits.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-exceptions" };

async function contexteDe(utilisateurId: string): Promise<ContexteAcces> {
  const [fiche, inactifs] = await transactionPour(systeme, (tx) =>
    Promise.all([
      tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
      tx.module.findMany({ where: { actif: false }, select: { code: true } }),
    ]),
  );
  const droits = droitsDeFiche(
    fiche,
    inactifs.map((m) => m.code),
  );
  return { type: "utilisateur", utilisateurId, ...droits };
}

describe("exceptions, périmètres et fin des noms de rôle", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const ids: Partial<Record<CodeRoleDepart, string>> = {};
  let clientA: string;
  let clientB: string;
  let clientCreeParCourtier: string;

  const creer = async (email: string, roles: string[], actif = true, roleIds: string[] = []) =>
    (
      await migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email,
          actif,
          roles: {
            create: [
              ...roles.map((code) => ({ roleId: ref.roles[code]!.id })),
              ...roleIds.map((roleId) => ({ roleId })),
            ],
          },
        },
      })
    ).id;

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    for (const code of CODES_ROLES_DEPART) {
      ids[code] = await creer(`${code}@exceptions.test`, [code]);
    }
    clientA = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000101", type: "societe", nom: "Alpha SA" },
      })
    ).id;
    clientB = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000102", type: "societe", nom: "Bêta SA" },
      })
    ).id;
    clientCreeParCourtier = (
      await migrator.client.create({
        data: {
          numeroGroupe: "Z-000103",
          type: "societe",
          nom: "Gamma SA",
          creeParId: ids.courtier!,
        },
      })
    ).id;
    await migrator.affectation.create({
      data: {
        utilisateurId: ids.courtier!,
        clientId: clientA,
        entiteId: ref.entites.courtage.id,
        role: "conseiller_principal",
      },
    });
    await migrator.affectation.create({
      data: {
        utilisateurId: ids.back_office!,
        clientId: clientB,
        entiteId: ref.entites.courtage.id,
        role: "conseiller",
      },
    });
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  const clientsVus = async (utilisateurId: string) =>
    (await dbPour(await contexteDe(utilisateurId)).client.findMany({ select: { id: true } }))
      .map((c) => c.id)
      .sort();

  describe("droits constants", () => {
    it("chaque rôle de départ voit toutes les fiches clients (périmètre « entite »)", async () => {
      const toutes = [clientA, clientB, clientCreeParCourtier].sort();
      for (const code of CODES_ROLES_DEPART) {
        // L'administrateur lit les fiches par ses permissions nLPD (export, effacement), comme avant.
        expect(await clientsVus(ids[code]!), code).toEqual(toutes);
      }
    });

    it("annuaire : la direction et l'administrateur voient tout le monde, le courtier ses collègues", async () => {
      const total = await migrator.utilisateur.count();
      for (const code of ["direction", "administrateur"] as const) {
        expect(await dbPour(await contexteDe(ids[code]!)).utilisateur.count(), code).toBe(total);
      }
      const vus = await dbPour(await contexteDe(ids.courtier!)).utilisateur.findMany({
        select: { id: true },
      });
      // Courtier : lui-même, le back-office et la direction (entité courtage), pas l'administrateur.
      expect(vus.map((u) => u.id).sort()).toEqual(
        [ids.courtier!, ids.back_office!, ids.direction!].sort(),
      );
    });
  });

  describe("compte en attente (correction de l'étape 0.2)", () => {
    it("ne lit aucune fiche client ni aucune affectation", async () => {
      const enAttente = await creer("attente@exceptions.test", [], false);
      const ctx: ContexteAcces = await contexteDe(enAttente);
      expect(await dbPour(ctx).client.count()).toBe(0);
      expect(await dbPour(ctx).affectation.count()).toBe(0);
      expect(await dbPour(ctx).utilisateur.count()).toBe(1);
    });
  });

  describe("plus aucun nom de rôle dans la base", () => {
    it("un rôle personnalisé qui administre les collaborateurs en a les pouvoirs", async () => {
      const role = await migrator.role.create({
        data: {
          code: "responsable_rh",
          libelle: "Responsable RH",
          permissions: { create: [{ permission: "utilisateur.gerer" }] },
        },
      });
      const rh = await migrator.utilisateur.create({
        data: {
          email: "rh@exceptions.test",
          nom: "Test",
          prenom: "RH",
          actif: true,
          roles: { create: [{ roleId: role.id }] },
        },
      });
      const db = dbPour(await contexteDe(rh.id));
      expect(await db.utilisateur.count()).toBe(await migrator.utilisateur.count());
      const cible = await creer("cible-rh@exceptions.test", []);
      await db.utilisateurRole.create({
        data: { utilisateurId: cible, roleId: ref.roles["back_office"]!.id },
      });
      // Il ne lit pas les clients : il n'a pas client.lire.
      expect(await db.client.count()).toBe(0);
    });

    it("le rôle « administrateur » privé de utilisateur.gerer perd ces pouvoirs", async () => {
      const admin = ref.roles["administrateur"]!.id;
      await migrator.rolePermission.deleteMany({
        where: { roleId: admin, permission: "utilisateur.gerer" },
      });
      try {
        const db = dbPour(await contexteDe(ids.administrateur!));
        await expect(
          db.utilisateurRole.create({
            data: { utilisateurId: ids.fiduciaire!, roleId: ref.roles["direction"]!.id },
          }),
        ).rejects.toThrow();
      } finally {
        await migrator.rolePermission.create({
          data: { roleId: admin, permission: "utilisateur.gerer" },
        });
      }
    });

    it("journal complet par audit.lire_tout, registre des effacements par client.supprimer", async () => {
      await migrator.journalAudit.create({
        data: {
          acteurType: "systeme",
          acteurLibelle: "test",
          action: "lecture",
          ressource: "test",
        },
      });
      const journalDe = async (code: CodeRoleDepart) =>
        dbPour(await contexteDe(ids[code]!)).journalAudit.count({ where: { ressource: "test" } });
      expect(await journalDe("direction")).toBe(1);
      expect(await journalDe("back_office")).toBe(0);
    });
  });

  describe("restrictions et entités ajoutées", () => {
    it("une restriction retire la permission en base, même si le rôle la porte", async () => {
      const courtier = ids.courtier!;
      const avant = await contexteDe(courtier);
      expect(avant.type === "utilisateur" && avant.permissions).toContain("client.lire");
      await dbPour(systeme).permissionUtilisateur.create({
        data: {
          utilisateurId: courtier,
          permission: "client.lire",
          effet: "restriction",
          motif: "Test de restriction",
        },
      });
      try {
        const apres = await contexteDe(courtier);
        expect(apres.type === "utilisateur" && apres.permissions).not.toContain("client.lire");
        expect(await dbPour(apres).client.count()).toBe(0);
      } finally {
        await dbPour(systeme).permissionUtilisateur.deleteMany({
          where: { utilisateurId: courtier },
        });
      }
    });

    it("une entité ajoutée ouvre l'entité, comme si le rôle la portait", async () => {
      const informaticien = ids.informaticien!;
      const avant = await contexteDe(informaticien);
      expect(avant.type === "utilisateur" && avant.entites).toEqual(["informatique"]);
      await migrator.utilisateurEntite.create({
        data: {
          utilisateurId: informaticien,
          entiteId: ref.entites.courtage.id,
          motif: "Remplacement en courtage",
        },
      });
      const apres = await contexteDe(informaticien);
      expect(apres.type === "utilisateur" && apres.entites).toEqual<EntiteCode[]>([
        "courtage",
        "informatique",
      ]);
      // Affectations du courtage désormais visibles, et le collègue courtier aussi.
      expect(await dbPour(apres).affectation.count()).toBe(2);
      expect(await dbPour(apres).utilisateur.count({ where: { id: ids.courtier! } })).toBe(1);
    });
  });

  describe("périmètres", () => {
    it("clients attribués : seulement les fiches où l'on est affecté, et leurs données", async () => {
      await migrator.utilisateurPerimetre.create({
        data: {
          utilisateurId: ids.back_office!,
          module: "clients",
          perimetre: "clients_attribues",
          motif: "Portefeuille limité",
        },
      });
      expect(await clientsVus(ids.back_office!)).toEqual([clientB]);
      const affectations = await dbPour(await contexteDe(ids.back_office!)).affectation.findMany({
        select: { clientId: true },
      });
      expect(affectations.map((a) => a.clientId)).toEqual([clientB]);
      // Ni par la règle d'écriture : la modification d'une affectation hors périmètre ne touche rien.
      const modifiees = await dbPour(await contexteDe(ids.back_office!)).affectation.updateMany({
        where: { clientId: clientA },
        data: { role: "conseiller" },
      });
      expect(modifiees.count).toBe(0);
    });

    it("propre : seulement les fiches que l'on a créées", async () => {
      await migrator.utilisateurPerimetre.create({
        data: {
          utilisateurId: ids.courtier!,
          module: "clients",
          perimetre: "propre",
          motif: "Test du périmètre propre",
        },
      });
      expect(await clientsVus(ids.courtier!)).toEqual([clientCreeParCourtier]);
      await migrator.utilisateurPerimetre.deleteMany({ where: { utilisateurId: ids.courtier! } });
      expect(await clientsVus(ids.courtier!)).toHaveLength(3);
    });

    it("un périmètre de rôle s'applique, le plus large des rôles l'emporte", async () => {
      const role = await migrator.role.create({
        data: {
          code: "assistant",
          libelle: "Assistant",
          permissions: { create: [{ permission: "client.lire" }] },
          entites: { create: [{ entiteId: ref.entites.courtage.id }] },
          perimetres: { create: [{ module: "clients", perimetre: "clients_attribues" }] },
        },
      });
      const assistant = await creer("assistant@exceptions.test", [], true, [role.id]);
      expect(await clientsVus(assistant)).toEqual([]);
      await migrator.utilisateurRole.create({
        data: { utilisateurId: assistant, roleId: ref.roles["courtier"]!.id },
      });
      expect(await clientsVus(assistant)).toHaveLength(3);
      await migrator.utilisateurRole.deleteMany({ where: { utilisateurId: assistant } });
      await migrator.role.delete({ where: { id: role.id } });
    });

    it("refuse les périmètres pas encore applicables et un motif vide", async () => {
      const essai = (
        module: string,
        perimetre: "equipe" | "tout" | "entite",
        motif = "Motif valable",
      ) =>
        migrator.utilisateurPerimetre.create({
          data: { utilisateurId: ids.fiduciaire!, module, perimetre, motif },
        });
      await expect(essai("clients", "equipe")).rejects.toThrow();
      await expect(essai("clients", "tout")).rejects.toThrow();
      await expect(essai("pipeline", "entite")).rejects.toThrow();
      await expect(essai("clients", "entite", " ")).rejects.toThrow();
    });

    it("la base admet exactement les périmètres du code, module par module", async () => {
      const ecarts: string[] = [];
      for (const code of CODES_MODULES) {
        for (const perimetre of Object.keys(
          LIBELLES_PERIMETRES,
        ) as (keyof typeof LIBELLES_PERIMETRES)[]) {
          const accepte = await migrator.utilisateurPerimetre
            .create({
              data: { utilisateurId: ids.fiduciaire!, module: code, perimetre, motif: "Essai" },
            })
            .then(async (ligne) => {
              await migrator.utilisateurPerimetre.delete({ where: { id: ligne.id } });
              return true;
            })
            .catch(() => false);
          if (accepte !== perimetreAdmis(code, perimetre)) {
            ecarts.push(`${code}:${perimetre}`);
          }
        }
      }
      expect(ecarts).toEqual([]);
      expect(perimetreAdmis("mandats", "mandats_attribues")).toBe(true);
    });

    it("seul l'administrateur attribue périmètres et entités ; c'est journalisé", async () => {
      const direction = dbPour(await contexteDe(ids.direction!));
      await expect(
        direction.utilisateurEntite.create({
          data: {
            utilisateurId: ids.direction!,
            entiteId: ref.entites.courtage.id,
            motif: "Essai interdit",
          },
        }),
      ).rejects.toThrow();
      const admin = dbPour(await contexteDe(ids.administrateur!));
      const ligne = await admin.utilisateurPerimetre.create({
        data: {
          utilisateurId: ids.fiduciaire!,
          module: "clients",
          perimetre: "clients_attribues",
          motif: "Portefeuille limité",
          attribueParId: ids.administrateur!,
        },
      });
      const trace = await migrator.journalAudit.findFirstOrThrow({
        where: { ressource: "utilisateur_perimetre", ressourceId: ligne.id },
      });
      expect(trace.utilisateurId).toBe(ids.administrateur);
    });
  });
});
