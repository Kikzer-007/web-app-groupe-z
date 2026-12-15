import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 0, étape 0.7 : collaborateurs, vérifiés en base (annuaire par
 * périmètre, responsable d'équipe, motif d'absence, coût horaire).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-collaborateurs" };
type ContexteUtilisateur = Extract<ContexteAcces, { type: "utilisateur" }>;

async function contexteDe(utilisateurId: string): Promise<ContexteUtilisateur> {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
  );
  const { roles, entites, permissions, perimetres } = droitsDeFiche(fiche);
  return { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres };
}

describe("collaborateurs", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const u: Record<string, string> = {};
  const fiche: Record<string, string> = {};
  let equipe: string;
  let prestation: string;
  let niveau: string;

  const creer = async (nom: string, role: string) => {
    const id = (
      await migrator.utilisateur.create({
        data: {
          email: `${nom}@collaborateurs.test`,
          nom,
          prenom: nom,
          actif: true,
          roles: { create: [{ roleId: ref.roles[role]!.id }] },
        },
      })
    ).id;
    u[nom] = id;
    fiche[nom] = (
      await migrator.collaborateur.findUniqueOrThrow({ where: { utilisateurId: id } })
    ).id;
  };

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    await creer("direction", "direction");
    await creer("responsable", "courtier");
    await creer("membre", "courtier");
    await creer("collegue", "courtier");
    await creer("fiduciaire", "fiduciaire");
    equipe = (
      await migrator.equipe.create({
        data: {
          entiteId: ref.entites.courtage.id,
          libelle: "Équipe A",
          responsableId: u["responsable"]!,
        },
      })
    ).id;
    await migrator.collaborateur.update({
      where: { id: fiche["membre"]! },
      data: { equipeId: equipe },
    });
    await migrator.collaborateurContrat.create({
      data: {
        collaborateurId: fiche["membre"]!,
        dateEntree: new Date("2026-01-01"),
        tauxActivite: 80,
      },
    });
    await migrator.absence.create({
      data: {
        collaborateurId: fiche["membre"]!,
        du: new Date("2026-12-15"),
        au: new Date("2026-12-16"),
        type: "maladie",
      },
    });
    prestation = (
      await migrator.prestation.create({
        data: { code: "analyse", libelle: "Analyse", entiteId: ref.entites.courtage.id },
      })
    ).id;
    niveau = (await migrator.niveauCompetence.findUniqueOrThrow({ where: { code: "autonome" } }))
      .id;
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  const db = async (nom: string) => dbPour(await contexteDe(u[nom]!));

  it("chaque nouvel utilisateur reçoit sa fiche", async () => {
    expect(Object.values(fiche)).toHaveLength(5);
  });

  it("l'annuaire suit le périmètre : entité par défaut, tout pour la direction", async () => {
    const vus = async (nom: string) =>
      (await (await db(nom)).collaborateur.findMany({ select: { utilisateurId: true } }))
        .map((c) => c.utilisateurId)
        .sort();
    const courtage = [u["responsable"]!, u["membre"]!, u["collegue"]!, u["direction"]!].sort();
    expect(await vus("collegue")).toEqual(courtage);
    expect(await vus("direction")).toHaveLength(5);
    expect(await vus("fiduciaire")).not.toContain(u["membre"]);
  });

  it("un périmètre « équipe » ne montre que ses équipes ; « tout » ouvre aussi les noms", async () => {
    await migrator.utilisateurPerimetre.create({
      data: {
        utilisateurId: u["membre"]!,
        module: "collaborateurs",
        perimetre: "equipe",
        motif: "Essai",
      },
    });
    const membre = await db("membre");
    expect((await membre.collaborateur.findMany()).map((c) => c.utilisateurId).sort()).toEqual(
      [u["membre"]!].sort(),
    );
    await migrator.utilisateurPerimetre.update({
      where: { utilisateurId_module: { utilisateurId: u["membre"]!, module: "collaborateurs" } },
      data: { perimetre: "tout" },
    });
    const ouvert = await db("membre");
    expect(await ouvert.collaborateur.count()).toBe(5);
    expect(await ouvert.utilisateur.findUnique({ where: { id: u["fiduciaire"]! } })).not.toBeNull();
    await migrator.utilisateurPerimetre.deleteMany({ where: { utilisateurId: u["membre"]! } });
  });

  it("le responsable d'équipe voit le taux d'activité, pas un simple collègue", async () => {
    expect(await (await db("responsable")).collaborateurContrat.count()).toBe(1);
    expect(await (await db("collegue")).collaborateurContrat.count()).toBe(0);
    expect(await (await db("membre")).collaborateurContrat.count()).toBe(1);
    expect(await (await db("direction")).collaborateurContrat.count()).toBe(1);
  });

  it("le motif d'absence reste à l'intéressé et aux RH ; les autres voient « absent »", async () => {
    for (const nom of ["responsable", "collegue"]) {
      const base = await db(nom);
      expect(await base.absence.count(), nom).toBe(0);
      const publiques = await base.$queryRaw<{ collaborateur_id: string; taux: number }[]>`
        SELECT collaborateur_id, taux FROM app_absences_publiques('2026-12-01'::date, '2026-12-31'::date)`;
      expect(publiques, nom).toEqual([{ collaborateur_id: fiche["membre"], taux: 100 }]);
    }
    expect((await (await db("membre")).absence.findFirstOrThrow()).type).toBe("maladie");
    expect(await (await db("direction")).absence.count()).toBe(1);
    // Hors périmètre : rien, même sans le type.
    const fiduciaire = await db("fiduciaire");
    expect(
      await fiduciaire.$queryRaw`SELECT 1 FROM app_absences_publiques('2026-12-01'::date, '2026-12-31'::date)`,
    ).toEqual([]);
  });

  it("le coût horaire : direction seule, valeur masquée dans le journal", async () => {
    const direction = await db("direction");
    const cout = await direction.coutHoraire.create({
      data: {
        collaborateurId: fiche["membre"]!,
        valeur: "88.50",
        valableDu: new Date("2026-01-01"),
        motif: "Budget 2026",
        saisiParId: u["direction"]!,
      },
    });
    expect(await direction.coutHoraire.count()).toBe(1);
    expect(await (await db("membre")).coutHoraire.count()).toBe(0);
    expect(await (await db("responsable")).coutHoraire.count()).toBe(0);
    await expect(
      (await db("responsable")).coutHoraire.create({
        data: {
          collaborateurId: fiche["membre"]!,
          valeur: "1",
          valableDu: new Date("2026-01-01"),
          motif: "Essai",
        },
      }),
    ).rejects.toThrow();
    const journal = await migrator.journalAudit.findFirstOrThrow({
      where: { ressource: "cout_horaire", ressourceId: cout.id },
    });
    expect((journal.apres as Record<string, unknown>)["valeur"]).toBe("(masqué)");
    expect((journal.apres as Record<string, unknown>)["motif"]).toBe("Budget 2026");
  });

  it("le responsable évalue les compétences de son équipe, pas un collègue", async () => {
    const donnees = {
      collaborateurId: fiche["membre"]!,
      prestationId: prestation,
      niveauId: niveau,
    };
    await expect((await db("collegue")).competence.create({ data: donnees })).rejects.toThrow();
    await (await db("responsable")).competence.create({ data: donnees });
    expect(await (await db("collegue")).competence.count()).toBe(1);
    await expect(
      (await db("responsable")).competence.create({
        data: { ...donnees, collaborateurId: fiche["collegue"]! },
      }),
    ).rejects.toThrow();
  });

  it("seule la direction modifie la fiche", async () => {
    const parCollegue = await (
      await db("collegue")
    ).collaborateur.updateMany({ where: { id: fiche["membre"]! }, data: { fonction: "Pirate" } });
    expect(parCollegue.count).toBe(0);
    const parDirection = await (
      await db("direction")
    ).collaborateur.updateMany({ where: { id: fiche["membre"]! }, data: { fonction: "Courtier" } });
    expect(parDirection.count).toBe(1);
    await expect(
      migrator.collaborateur.update({
        where: { id: fiche["membre"]! },
        data: { superieurId: u["membre"]! },
      }),
    ).rejects.toThrow();
  });
});
