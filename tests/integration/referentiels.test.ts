import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { chargerCorrespondance } from "@/lib/mandats/reprise";
import { CANTONS } from "@/lib/referentiels/cantons";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 0, étape 0.6 : référentiels (équipes, prestations, niveaux,
 * cantons), lus par tous et tenus avec `referentiel.gerer`, vérifiés en base.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-referentiels" };

type ContexteUtilisateur = Extract<ContexteAcces, { type: "utilisateur" }>;

async function contexteDe(utilisateurId: string): Promise<ContexteUtilisateur> {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
  );
  const { roles, entites, permissions, perimetres } = droitsDeFiche(fiche);
  return { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres };
}

describe("référentiels", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    for (const code of ["courtier", "direction", "administrateur"]) {
      ids[code] = (
        await migrator.utilisateur.create({
          data: {
            email: `${code}@referentiels.test`,
            nom: "Test",
            prenom: code,
            actif: true,
            roles: { create: [{ roleId: ref.roles[code]!.id }] },
          },
        })
      ).id;
    }
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  const db = async (code: string) => dbPour(await contexteDe(ids[code]!));

  it("la migration pose les 26 cantons et les 5 niveaux de départ", async () => {
    const cantons = await migrator.canton.findMany({ orderBy: { code: "asc" } });
    expect(Object.fromEntries(cantons.map((c) => [c.code, c.libelle]))).toEqual(CANTONS);
    const niveaux = await migrator.niveauCompetence.findMany({ orderBy: { rang: "asc" } });
    expect(niveaux.map((n) => n.code)).toEqual([
      "ne_maitrise_pas",
      "en_formation",
      "avec_supervision",
      "autonome",
      "peut_controler",
    ]);
  });

  it("la direction et l'administrateur tiennent les référentiels, journalisés", async () => {
    expect((await contexteDe(ids["direction"]!)).permissions).toContain("referentiel.gerer");
    expect((await contexteDe(ids["administrateur"]!)).permissions).toContain("referentiel.gerer");
    const direction = await db("direction");
    const equipe = await direction.equipe.create({
      data: {
        entiteId: ref.entites.fiduciaire.id,
        libelle: "Comptabilité PME",
        responsableId: ids["direction"]!,
      },
    });
    const prestation = await (
      await db("administrateur")
    ).prestation.create({
      data: {
        code: "bouclement",
        libelle: "Bouclement annuel",
        entiteId: ref.entites.fiduciaire.id,
        tarifHoraireVente: "160.50",
      },
    });
    expect(prestation.tarifHoraireVente?.toString()).toBe("160.5");
    const journal = await migrator.journalAudit.findMany({
      where: { ressourceId: { in: [equipe.id, prestation.id] }, action: "creation" },
    });
    expect(journal.map((j) => j.ressource).sort()).toEqual(["equipe", "prestation"]);
  });

  it("un collaborateur lit les référentiels mais ne les modifie pas", async () => {
    const courtier = await db("courtier");
    expect(await courtier.equipe.count()).toBe(1);
    expect(await courtier.prestation.count()).toBe(1);
    expect(await courtier.niveauCompetence.count()).toBe(5);
    expect(await courtier.canton.count()).toBe(26);
    await expect(
      courtier.equipe.create({ data: { entiteId: ref.entites.courtage.id, libelle: "Pirates" } }),
    ).rejects.toThrow();
    const { count } = await courtier.prestation.updateMany({ data: { tarifHoraireVente: "1" } });
    expect(count).toBe(0);
    await expect(
      courtier.canton.create({ data: { code: "XX", libelle: "Inconnu" } }),
    ).rejects.toThrow();
  });

  it("les garde-fous de la base refusent une saisie invalide", async () => {
    const direction = await db("direction");
    await expect(
      direction.prestation.create({
        data: { code: "Mauvais Code", libelle: "Essai", entiteId: ref.entites.courtage.id },
      }),
    ).rejects.toThrow();
    await expect(
      direction.prestation.create({
        data: {
          code: "negatif",
          libelle: "Essai",
          entiteId: ref.entites.courtage.id,
          tarifHoraireVente: "-1",
        },
      }),
    ).rejects.toThrow();
    await expect(
      direction.niveauCompetence.create({ data: { code: "doublon", libelle: "Doublon", rang: 3 } }),
    ).rejects.toThrow();
  });

  it("correspondance des anciens services : direction seulement, même entité, lue par la reprise", async () => {
    const prestation = await migrator.prestation.findFirstOrThrow({
      select: { id: true, code: true, entiteId: true },
    });
    const autreEntite = Object.values(ref.entites).find((e) => e.id !== prestation.entiteId)!;
    const direction = await db("direction");
    await direction.correspondanceService.create({
      data: { entiteId: prestation.entiteId, service: "comptabilite", prestationId: prestation.id },
    });
    // Prestation d'une autre entité : refusée par la base.
    await expect(
      direction.correspondanceService.create({
        data: { entiteId: autreEntite.id, service: "comptabilite", prestationId: prestation.id },
      }),
    ).rejects.toThrow(/n'appartient pas à cette entité/);
    // Un collaborateur la lit, sans la modifier.
    const courtier = await db("courtier");
    expect(await courtier.correspondanceService.count()).toBe(1);
    await expect(
      courtier.correspondanceService.create({
        data: { entiteId: prestation.entiteId, service: "salaires", prestationId: prestation.id },
      }),
    ).rejects.toThrow();
    // La reprise la lit en codes de prestation.
    const entite = Object.entries(ref.entites).find(([, e]) => e.id === prestation.entiteId)![0];
    if (entite === "fiduciaire") {
      expect(await transactionPour(systeme, (tx) => chargerCorrespondance(tx))).toEqual({
        comptabilite: [prestation.code],
      });
    }
  });

  it("le canton d'un client doit exister", async () => {
    const base = { type: "societe" as const, nom: "Exemple SA", numeroGroupe: "Z-990001" };
    await expect(migrator.client.create({ data: { ...base, canton: "XX" } })).rejects.toThrow();
    const client = await migrator.client.create({ data: { ...base, canton: "VD" } });
    expect(client.canton).toBe("VD");
  });
});
