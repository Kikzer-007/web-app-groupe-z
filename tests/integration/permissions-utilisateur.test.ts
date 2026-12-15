import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 1, étape 1b : permissions individuelles (permission_utilisateur).
 * Qui les lit, qui les écrit, et ce qu'elles débloquent une fois posées dans
 * le contexte RLS (`app.permissions`).
 */

async function preparer() {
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
  const admin = await creer("admin@test.local", "administrateur");
  const direction = await creer("direction@test.local", "direction");
  const courtier = await creer("courtier@test.local", "courtier");
  const fiduciaire = await creer("fiduciaire@test.local", "fiduciaire");

  const client = await migrator.client.create({
    data: { numeroGroupe: "Z-000001", type: "societe", nom: "Boulangerie Fictive SA" },
  });
  const docSalaire = await migrator.document.create({
    data: {
      clientId: client.id,
      entiteId: entites.fiduciaire.id,
      nom: "Décompte salaire.pdf",
      categorie: "salaire",
      sensibilite: "salaire",
      mimeType: "application/pdf",
      taille: 10,
      sha256: "a".repeat(64),
      cleStockage: "test/salaire.pdf",
      deposeParId: fiduciaire.id,
    },
  });

  const ctx = (
    u: { id: string },
    role: CodeRoleDepart,
    codes: EntiteCode[],
    supplementaires: ("sensibilite.salaire.lire" | "document.supprimer")[] = [],
  ): ContexteAcces => ({
    type: "utilisateur",
    utilisateurId: u.id,
    roles: [role],
    entites: codes,
    permissions: permissionsEffectives({
      actif: true,
      role,
      entites: codes,
      permissionsSupplementaires: supplementaires,
    }),
  });
  const toutes: EntiteCode[] = ["courtage", "fiduciaire", "informatique"];
  return {
    entites,
    utilisateurs: { admin, direction, courtier, fiduciaire },
    client,
    docSalaire,
    ctxAdmin: ctx(admin, "administrateur", []),
    ctxDirection: ctx(direction, "direction", toutes),
    ctxDirectionSalaire: ctx(direction, "direction", toutes, ["sensibilite.salaire.lire"]),
    ctxCourtier: ctx(courtier, "courtier", ["courtage"]),
    ctxFiduciaire: ctx(fiduciaire, "fiduciaire", ["fiduciaire"]),
  };
}

describe("permissions individuelles", () => {
  let jeu: Awaited<ReturnType<typeof preparer>>;

  beforeAll(async () => {
    jeu = await preparer();
  });
  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("l'administrateur accorde une permission avec motif ; un courtier ne peut pas", async () => {
    const accordee = await dbPour(jeu.ctxAdmin).permissionUtilisateur.create({
      data: {
        utilisateurId: jeu.utilisateurs.direction.id,
        // Étape 0.4 : l'administrateur n'accorde qu'une permission qu'il détient.
        permission: "sync.lire",
        motif: "Contrôle des synchronisations pendant l'absence du back-office",
        accordeeParId: jeu.utilisateurs.admin.id,
      },
    });
    expect(accordee.permission).toBe("sync.lire");
    await expect(
      dbPour(jeu.ctxCourtier).permissionUtilisateur.create({
        data: {
          utilisateurId: jeu.utilisateurs.courtier.id,
          permission: "sensibilite.salaire.lire",
          motif: "Je me l'accorde moi-même",
        },
      }),
    ).rejects.toThrow(/row-level security/i);
  });

  it("le motif est obligatoire, même pour l'administrateur", async () => {
    await expect(
      dbPour(jeu.ctxAdmin).permissionUtilisateur.create({
        data: {
          utilisateurId: jeu.utilisateurs.courtier.id,
          permission: "sync.lire",
          motif: "  ",
        },
      }),
    ).rejects.toThrow(/motif_non_vide/);
  });

  it("chacun lit ses propres permissions ; la direction et l'administrateur lisent tout", async () => {
    expect(await dbPour(jeu.ctxDirection).permissionUtilisateur.count()).toBe(1);
    expect(await dbPour(jeu.ctxAdmin).permissionUtilisateur.count()).toBe(1);
    expect(await dbPour(jeu.ctxCourtier).permissionUtilisateur.count()).toBe(0);
    expect(await dbPour(jeu.ctxFiduciaire).permissionUtilisateur.count()).toBe(0);
  });

  it("la permission accordée, posée dans le contexte, rend le document salaire visible à la direction", async () => {
    expect(
      await dbPour(jeu.ctxDirection).document.findUnique({ where: { id: jeu.docSalaire.id } }),
    ).toBeNull();
    expect(
      await dbPour(jeu.ctxDirectionSalaire).document.findUnique({
        where: { id: jeu.docSalaire.id },
      }),
    ).toMatchObject({ id: jeu.docSalaire.id });
  });

  it("l'octroi et le retrait sont journalisés avec l'acteur", async () => {
    await dbPour(jeu.ctxAdmin).permissionUtilisateur.deleteMany({
      where: { utilisateurId: jeu.utilisateurs.direction.id },
    });
    const lignes = await migrator.journalAudit.findMany({
      where: { ressource: "permission_utilisateur" },
      orderBy: { horodatage: "asc" },
      select: { action: true, utilisateurId: true, apres: true, avant: true },
    });
    expect(lignes.map((l) => l.action)).toEqual(["creation", "suppression"]);
    expect(lignes.every((l) => l.utilisateurId === jeu.utilisateurs.admin.id)).toBe(true);
    expect((lignes[0]?.apres as { permission?: string }).permission).toBe("sync.lire");
  });
});
