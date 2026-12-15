import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import type { EntiteCode } from "@/generated/prisma/enums";
import { permissionsDeDepart, type CodeRoleDepart } from "@/lib/authz/permissions";
import { acteurDeDepart } from "@/lib/authz/decider";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, viderTables } from "./aide";

const PERIMETRES_HORS_DEFAUT = (role: CodeRoleDepart) => acteurDeDepart(role, []).perimetres;

/**
 * Recette phase 0 : « un utilisateur courtage ne peut pas lire une donnée
 * fiduciaire, même en appelant l'API directement ». Ici au niveau le plus bas :
 * la base refuse, quel que soit le code appelant.
 */

type Jeu = Awaited<ReturnType<typeof preparer>>;

async function preparer() {
  await viderTables();
  const { entites, roles } = await insererReferentiels();
  const { migrator } = await import("./aide");

  const creerUtilisateur = (email: string, role: keyof typeof roles) =>
    migrator.utilisateur.create({
      data: {
        email,
        nom: "Test",
        prenom: email.split("@")[0] ?? "",
        roles: { create: { roleId: roles[role]!.id } },
        actif: true,
      },
    });

  const courtier = await creerUtilisateur("courtier@test.local", "courtier");
  const fiduciaire = await creerUtilisateur("fiduciaire@test.local", "fiduciaire");
  const informaticien = await creerUtilisateur("informaticien@test.local", "informaticien");
  const direction = await creerUtilisateur("direction@test.local", "direction");
  const admin = await creerUtilisateur("admin@test.local", "administrateur");

  const client = await migrator.client.create({
    data: { numeroGroupe: "Z-000001", type: "societe", nom: "Boulangerie Fictive SA" },
  });

  const affCourtage = await migrator.affectation.create({
    data: {
      utilisateurId: courtier.id,
      clientId: client.id,
      entiteId: entites.courtage.id,
      role: "conseiller_principal",
    },
  });
  const affFiduciaire = await migrator.affectation.create({
    data: {
      utilisateurId: fiduciaire.id,
      clientId: client.id,
      entiteId: entites.fiduciaire.id,
      role: "conseiller_principal",
    },
  });
  const affInformatique = await migrator.affectation.create({
    data: {
      utilisateurId: informaticien.id,
      clientId: client.id,
      entiteId: entites.informatique.id,
      role: "gestionnaire",
    },
  });

  const ctx = (
    u: { id: string },
    role: CodeRoleDepart,
    entitesCodes: EntiteCode[],
  ): ContexteAcces => ({
    type: "utilisateur",
    utilisateurId: u.id,
    roles: [role],
    entites: entitesCodes,
    permissions: permissionsDeDepart(role),
    perimetres: PERIMETRES_HORS_DEFAUT(role),
  });

  return {
    entites,
    utilisateurs: { courtier, fiduciaire, informaticien, direction, admin },
    client,
    affectations: { affCourtage, affFiduciaire, affInformatique },
    ctxCourtier: ctx(courtier, "courtier", ["courtage"]),
    ctxFiduciaire: ctx(fiduciaire, "fiduciaire", ["fiduciaire"]),
    ctxDirection: ctx(direction, "direction", ["courtage", "fiduciaire", "informatique"]),
    ctxAdmin: ctx(admin, "administrateur", []),
    ctxService: { type: "service", libelle: "windmill" } as ContexteAcces,
  };
}

describe("Row Level Security", () => {
  let jeu: Jeu;

  beforeAll(async () => {
    jeu = await preparer();
  });
  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  describe("sans contexte", () => {
    it("le rôle applicatif ne voit aucune ligne", async () => {
      expect(await prismaBase.entite.count()).toBe(0);
      expect(await prismaBase.utilisateur.count()).toBe(0);
      expect(await prismaBase.client.count()).toBe(0);
      expect(await prismaBase.affectation.count()).toBe(0);
    });
    it("le rôle applicatif ne peut rien insérer", async () => {
      await expect(
        prismaBase.client.create({ data: { numeroGroupe: "Z-999", type: "personne", nom: "X" } }),
      ).rejects.toThrow(/row-level security/i);
    });
  });

  describe("un courtier", () => {
    it("voit les affectations du courtage et aucune de la fiduciaire", async () => {
      const db = dbPour(jeu.ctxCourtier);
      const visibles = await db.affectation.findMany();
      expect(visibles.map((a) => a.id)).toEqual([jeu.affectations.affCourtage.id]);
      expect(
        await db.affectation.findUnique({ where: { id: jeu.affectations.affFiduciaire.id } }),
      ).toBeNull();
    });

    it("ne peut pas créer une affectation dans la fiduciaire", async () => {
      const db = dbPour(jeu.ctxCourtier);
      await expect(
        db.affectation.create({
          data: {
            utilisateurId: jeu.utilisateurs.courtier.id,
            clientId: jeu.client.id,
            entiteId: jeu.entites.fiduciaire.id,
            role: "conseiller",
          },
        }),
      ).rejects.toThrow(/row-level security/i);
    });

    it("ne peut ni modifier ni supprimer une affectation fiduciaire", async () => {
      const db = dbPour(jeu.ctxCourtier);
      const maj = await db.affectation.updateMany({
        where: { id: jeu.affectations.affFiduciaire.id },
        data: { role: "conseiller" },
      });
      expect(maj.count).toBe(0);
      const suppr = await db.affectation.deleteMany({
        where: { id: jeu.affectations.affFiduciaire.id },
      });
      expect(suppr.count).toBe(0);
    });

    it("voit ses collègues du courtage et lui-même, pas les fiduciaires", async () => {
      const db = dbPour(jeu.ctxCourtier);
      const emails = (await db.utilisateur.findMany()).map((u) => u.email).sort();
      // La direction a accès aux trois entités : elle est donc une collègue du courtage.
      expect(emails).toEqual(["courtier@test.local", "direction@test.local"]);
      expect(emails).not.toContain("fiduciaire@test.local");
      expect(emails).not.toContain("admin@test.local");
    });

    it("voit la fiche client unique du groupe", async () => {
      const db = dbPour(jeu.ctxCourtier);
      expect(await db.client.count()).toBe(1);
    });

    it("est aussi bloqué en SQL direct, sans passer par Prisma", async () => {
      const lignes = await transactionPour(
        jeu.ctxCourtier,
        (tx) =>
          tx.$queryRaw<
            { n: bigint }[]
          >`SELECT count(*)::bigint AS n FROM affectation WHERE entite_id = ${jeu.entites.fiduciaire.id}`,
      );
      expect(Number(lignes[0]?.n)).toBe(0);
    });
  });

  describe("un contexte falsifié", () => {
    it("ne donne rien si l'utilisateur n'a pas d'identifiant", async () => {
      const db = dbPour({
        type: "utilisateur",
        utilisateurId: "",
        roles: ["direction"],
        entites: ["courtage", "fiduciaire", "informatique"],
        permissions: permissionsDeDepart("direction"),
      });
      expect(await db.affectation.count()).toBe(0);
    });
  });

  describe("la direction", () => {
    it("voit les affectations des trois entités et tous les utilisateurs", async () => {
      const db = dbPour(jeu.ctxDirection);
      expect(await db.affectation.count()).toBe(3);
      expect(await db.utilisateur.count()).toBe(5);
    });
  });

  describe("l'administrateur", () => {
    it("voit les utilisateurs, les fiches clients et leurs affectations (nLPD, Q18), sans pouvoir affecter", async () => {
      // Étape 8 : l'export nLPD doit lister les conseillers du client ; le titulaire de
      // nlpd.exporter lit donc les affectations, mais ne peut toujours pas en créer.
      const db = dbPour(jeu.ctxAdmin);
      expect(await db.utilisateur.count()).toBe(5);
      expect(await db.client.count()).toBe(1);
      expect(await db.affectation.count()).toBe(3);
      await expect(
        db.affectation.create({
          data: {
            utilisateurId: jeu.utilisateurs.admin.id,
            clientId: jeu.client.id,
            entiteId: jeu.entites.courtage.id,
            role: "conseiller",
          },
        }),
      ).rejects.toThrow(/row-level security/i);
    });
    it("ne gère pas les rôles : réservé au super-administrateur (étape 0.4)", async () => {
      const db = dbPour(jeu.ctxAdmin);
      expect(
        (
          await db.role.updateMany({
            where: { code: "courtier" },
            data: { description: "Conseiller en assurances" },
          })
        ).count,
      ).toBe(0);
    });
  });

  describe("un service (Windmill)", () => {
    it("voit tout", async () => {
      const db = dbPour(jeu.ctxService);
      expect(await db.affectation.count()).toBe(3);
      expect(await db.client.count()).toBe(1);
    });
  });

  describe("le journal d'audit", () => {
    it("chacun lit ses propres entrées, la direction lit tout", async () => {
      const dbCourtier = dbPour(jeu.ctxCourtier);
      const dbFiduciaire = dbPour(jeu.ctxFiduciaire);
      await dbCourtier.journalAudit.create({
        data: {
          acteurType: "utilisateur",
          utilisateurId: jeu.utilisateurs.courtier.id,
          action: "lecture",
          ressource: "client",
          ressourceId: jeu.client.id,
        },
      });
      await dbFiduciaire.journalAudit.create({
        data: {
          acteurType: "utilisateur",
          utilisateurId: jeu.utilisateurs.fiduciaire.id,
          action: "lecture",
          ressource: "client",
          ressourceId: jeu.client.id,
        },
      });
      // Les triggers ajoutent aussi des entrées de modification : on compte les lectures.
      expect(await dbCourtier.journalAudit.count({ where: { action: "lecture" } })).toBe(1);
      expect(
        await dbPour(jeu.ctxDirection).journalAudit.count({ where: { action: "lecture" } }),
      ).toBe(2);
      expect(await dbPour(jeu.ctxAdmin).journalAudit.count({ where: { action: "lecture" } })).toBe(
        2,
      );
    });
  });
});
