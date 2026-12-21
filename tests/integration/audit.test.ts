import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionsDeDepart } from "@/lib/authz/permissions";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { journaliserEvenement, journaliserLecture } from "@/lib/audit";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

describe("journal d'audit", () => {
  let courtier: { id: string };
  let direction: { id: string };
  let entiteCourtage: { id: string };
  let ctxCourtier: ContexteAcces;
  let ctxDirection: ContexteAcces;

  beforeAll(async () => {
    await viderTables();
    const { entites, roles } = await insererReferentiels();
    entiteCourtage = entites.courtage;
    courtier = await migrator.utilisateur.create({
      data: {
        email: "c@test.local",
        nom: "C",
        prenom: "C",
        roles: { create: { roleId: roles["courtier"]!.id } },
        actif: true,
      },
    });
    direction = await migrator.utilisateur.create({
      data: {
        email: "d@test.local",
        nom: "D",
        prenom: "D",
        roles: { create: { roleId: roles["direction"]!.id } },
        actif: true,
      },
    });
    ctxCourtier = {
      type: "utilisateur",
      utilisateurId: courtier.id,
      roles: ["courtier"],
      entites: ["courtage"],
      permissions: permissionsDeDepart("courtier"),
      requete: { requeteId: "req_audit_00000001", ip: "203.0.113.9", userAgent: "vitest" },
    };
    ctxDirection = {
      type: "utilisateur",
      utilisateurId: direction.id,
      roles: ["direction"],
      entites: ["courtage", "fiduciaire", "informatique"],
      permissions: permissionsDeDepart("direction"),
    };
    // Repart d'un journal vide : les référentiels insérés par le migrator ont aussi été audités.
    await migrator.journalAudit.deleteMany();
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("journalise automatiquement une création avec l'acteur et la requête", async () => {
    const client = await dbPour(ctxCourtier).client.create({
      data: { numeroGroupe: "Z-000010", type: "societe", nom: "Garage Fictif Sàrl" },
    });
    const entrees = await migrator.journalAudit.findMany({
      where: { ressource: "client", ressourceId: client.id },
    });
    expect(entrees).toHaveLength(1);
    const e = entrees[0]!;
    expect(e.action).toBe("creation");
    expect(e.acteurType).toBe("utilisateur");
    expect(e.utilisateurId).toBe(courtier.id);
    expect(e.clientId).toBe(client.id);
    expect(e.requeteId).toBe("req_audit_00000001");
    expect(e.ip).toBe("203.0.113.9");
    expect(e.userAgent).toBe("vitest");
    expect(e.avant).toBeNull();
    expect((e.apres as { nom: string }).nom).toBe("Garage Fictif Sàrl");
  });

  it("journalise une modification avec l'état avant et après", async () => {
    const client = await migrator.client.findUniqueOrThrow({ where: { numeroGroupe: "Z-000010" } });
    await dbPour(ctxCourtier).client.update({
      where: { id: client.id },
      data: { localite: "Bussigny" },
    });
    const e = await migrator.journalAudit.findFirstOrThrow({
      where: { ressource: "client", ressourceId: client.id, action: "modification" },
    });
    // Le statut se déduit des services (étape 5.3) : on modifie la localité.
    expect((e.avant as { localite: string | null }).localite).toBe(client.localite);
    expect((e.apres as { localite: string }).localite).toBe("Bussigny");
  });

  it("n'écrit rien pour une modification sans changement", async () => {
    const client = await migrator.client.findUniqueOrThrow({ where: { numeroGroupe: "Z-000010" } });
    const avant = await migrator.journalAudit.count();
    // updated_at change à chaque update Prisma ; on passe donc par SQL pour un vrai no-op.
    await migrator.$executeRaw`UPDATE client SET statut = statut WHERE id = ${client.id}`;
    expect(await migrator.journalAudit.count()).toBe(avant);
  });

  it("journalise une suppression même si la ligne n'existe plus", async () => {
    const client = await migrator.client.findUniqueOrThrow({ where: { numeroGroupe: "Z-000010" } });
    await dbPour(ctxDirection).client.delete({ where: { id: client.id } });
    const e = await migrator.journalAudit.findFirstOrThrow({
      where: { ressource: "client", ressourceId: client.id, action: "suppression" },
    });
    expect(e.utilisateurId).toBe(direction.id);
    expect(e.clientId).toBeNull();
    expect((e.avant as { nom: string }).nom).toBe("Garage Fictif Sàrl");
  });

  it("journalise les affectations avec leur entité", async () => {
    const client = await dbPour(ctxCourtier).client.create({
      data: { numeroGroupe: "Z-000011", type: "personne", nom: "Jeanne Fictive" },
    });
    const aff = await dbPour(ctxCourtier).affectation.create({
      data: {
        utilisateurId: courtier.id,
        clientId: client.id,
        entiteId: entiteCourtage.id,
        role: "conseiller_principal",
      },
    });
    const e = await migrator.journalAudit.findFirstOrThrow({
      where: { ressource: "affectation", ressourceId: aff.id },
    });
    expect(e.entiteId).toBe(entiteCourtage.id);
    expect(e.clientId).toBe(client.id);
  });

  it("enregistre une lecture de fiche", async () => {
    const client = await migrator.client.findUniqueOrThrow({ where: { numeroGroupe: "Z-000011" } });
    await journaliserLecture(ctxCourtier, {
      ressource: "client",
      ressourceId: client.id,
      clientId: client.id,
    });
    const e = await migrator.journalAudit.findFirstOrThrow({
      where: { action: "lecture", ressourceId: client.id },
    });
    expect(e.utilisateurId).toBe(courtier.id);
    expect(e.ip).toBe("203.0.113.9");
  });

  it("enregistre un refus d'accès et une connexion refusée d'un inconnu", async () => {
    await journaliserEvenement(ctxCourtier, {
      action: "acces_refuse",
      ressource: "permission:entite.fiduciaire.acceder",
      details: { raison: "entite_non_autorisee" },
    });
    await journaliserEvenement(
      { type: "systeme", libelle: "sso", requete: { ip: "203.0.113.10" } },
      {
        action: "connexion_refusee",
        ressource: "sso",
        details: { email: "inconnu@test.local", raison: "mfa_absente" },
      },
    );
    const refus = await migrator.journalAudit.findFirstOrThrow({
      where: { action: "acces_refuse" },
    });
    expect(refus.utilisateurId).toBe(courtier.id);
    const connexion = await migrator.journalAudit.findFirstOrThrow({
      where: { action: "connexion_refusee" },
    });
    expect(connexion.acteurType).toBe("systeme");
    expect(connexion.acteurLibelle).toBe("sso");
    expect((connexion.apres as { raison: string }).raison).toBe("mfa_absente");
  });

  it("garde la trace d'un acteur dont l'utilisateur n'existe pas", async () => {
    await dbPour({
      type: "utilisateur",
      utilisateurId: "fantome",
      roles: ["direction"],
      entites: ["courtage", "fiduciaire", "informatique"],
      permissions: permissionsDeDepart("direction"),
    }).client.create({
      data: { numeroGroupe: "Z-000012", type: "societe", nom: "Fantôme SA" },
    });
    const e = await migrator.journalAudit.findFirstOrThrow({
      where: {
        ressource: "client",
        action: "creation",
        apres: { path: ["numero_groupe"], equals: "Z-000012" },
      },
    });
    expect(e.utilisateurId).toBeNull();
    expect(e.acteurLibelle).toBe("utilisateur:fantome");
  });

  it("garde aussi la trace applicative (lecture, événement) d'un utilisateur disparu", async () => {
    const fantome = {
      type: "utilisateur" as const,
      utilisateurId: "fantome-session",
      roles: ["administrateur"],
      entites: [],
      permissions: permissionsDeDepart("administrateur"),
      requete: { ip: "203.0.113.11" },
    };
    await journaliserEvenement(fantome, { action: "deconnexion", ressource: "sso" });
    await journaliserLecture(fantome, { ressource: "utilisateur", ressourceId: "x" });
    const lignes = await migrator.journalAudit.findMany({
      where: { acteurLibelle: "utilisateur:fantome-session" },
      orderBy: { horodatage: "asc" },
    });
    expect(lignes.map((l) => [l.action, l.utilisateurId, l.ip])).toEqual([
      ["deconnexion", null, "203.0.113.11"],
      ["lecture", null, "203.0.113.11"],
    ]);
  });

  it("le rôle applicatif ne peut pas désactiver le trigger ni appeler la fonction", async () => {
    await expect(
      prismaBase.$executeRawUnsafe('ALTER TABLE "client" DISABLE TRIGGER audit_client'),
    ).rejects.toThrow(/must be owner|permission denied/i);
    await expect(prismaBase.$executeRawUnsafe("SELECT audit_modification()")).rejects.toThrow(
      /permission denied|trigger functions/i,
    );
  });
});
