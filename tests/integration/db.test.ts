import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { permissionsDeDepart } from "@/lib/authz/permissions";
import { dbPour, transactionPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, viderTables } from "./aide";

describe("couche base de données", () => {
  beforeAll(async () => {
    await viderTables();
    await insererReferentiels();
  });
  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("pose le contexte d'accès dans la transaction", async () => {
    const lignes = await transactionPour(
      {
        type: "utilisateur",
        utilisateurId: "u-test",
        roles: ["courtier"],
        entites: ["courtage"],
        permissions: permissionsDeDepart("courtier"),
        requete: { requeteId: "req-1" },
      },
      (tx) =>
        tx.$queryRaw<{ u: string; r: string; e: string; q: string }[]>`
          SELECT current_setting('app.utilisateur_id', true) AS u,
                 current_setting('app.roles', true) AS r,
                 current_setting('app.entites', true) AS e,
                 current_setting('app.requete_id', true) AS q`,
    );
    expect(lignes[0]).toEqual({ u: "u-test", r: "courtier", e: "courtage", q: "req-1" });
  });

  it("ne laisse pas fuir le contexte hors de la transaction", async () => {
    const lignes = await prismaBase.$queryRaw<{ u: string | null }[]>`
      SELECT current_setting('app.utilisateur_id', true) AS u`;
    expect(lignes[0]?.u ?? "").toBe("");
  });

  it("lit les référentiels avec le rôle applicatif", async () => {
    const db = dbPour({ type: "systeme", libelle: "test" });
    const entites = await db.entite.findMany({ orderBy: { code: "asc" } });
    expect(entites.map((e) => e.code)).toEqual(["courtage", "fiduciaire", "informatique"]);
  });

  it("interdit au rôle applicatif de modifier ou supprimer le journal d'audit", async () => {
    await expect(prismaBase.$executeRawUnsafe('DELETE FROM "journal_audit"')).rejects.toThrow(
      /permission denied|droit refusé/i,
    );
    await expect(
      prismaBase.$executeRawUnsafe(`UPDATE "journal_audit" SET "ressource" = 'x'`),
    ).rejects.toThrow(/permission denied|droit refusé/i);
  });

  it("interdit au rôle applicatif tout DDL", async () => {
    await expect(prismaBase.$executeRawUnsafe('CREATE TABLE "pirate" (id int)')).rejects.toThrow(
      /permission denied|droit refusé/i,
    );
  });
});
