import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  appliquerReprise,
  CORRESPONDANCE_FICTIVE,
  planifierReprise,
  type PlanReprise,
} from "@/lib/mandats/reprise";
import type { DbTransaction } from "@/lib/db";
import { aCompleter, FILTRE_A_COMPLETER } from "@/lib/mandats/portefeuille";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 1, étape 1.6 : rattachement des tâches et échéances, reprise des
 * clients fiduciaires (docs/plans/fms-lot-1.md § 4.5 et § 8), sur la base.
 */

const DATE_REPRISE = new Date("2027-01-01T00:00:00Z");

describe("rattachements et reprise des mandats", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const u: Record<string, string> = {};
  const c: Record<string, string> = {};
  let comptabilite: string;

  const enSysteme = <T>(fn: (tx: DbTransaction) => Promise<T>) =>
    migrator.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.acteur_type', 'systeme', true),
        set_config('app.acteur_libelle', 'test-reprise', true)`;
      return fn(tx);
    });

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    for (const [cle, actif] of [
      ["resp", true],
      ["collegue", true],
      ["parti", false],
    ] as const) {
      u[cle] = (
        await migrator.utilisateur.create({
          data: {
            email: `${cle}@reprise.test`,
            nom: "Test",
            prenom: cle,
            actif,
            roles: { create: [{ roleId: ref.roles["fiduciaire"]!.id }] },
          },
        })
      ).id;
    }
    comptabilite = (
      await migrator.prestation.create({
        data: {
          code: "comptabilite",
          libelle: "Comptabilité",
          entiteId: ref.entites.fiduciaire.id,
        },
      })
    ).id;
    const fid = ref.entites.fiduciaire.id;
    const client = async (
      cle: string,
      statut: "actif" | "souhaite" | "termine",
      affectations: [string, "conseiller_principal" | "conseiller" | "gestionnaire"][],
    ) => {
      c[cle] = (
        await migrator.client.create({
          data: {
            numeroGroupe: `Z-0009${Object.keys(c).length + 10}`,
            type: "societe",
            nom: `Client ${cle}`,
            entites: {
              create: [
                {
                  entiteId: fid,
                  statut,
                  services: ["comptabilite", "astrologie"],
                  depuis: new Date("2024-03-01"),
                },
              ],
            },
            affectations: {
              create: affectations.map(([cleU, role]) => ({
                utilisateurId: u[cleU]!,
                entiteId: fid,
                role,
              })),
            },
          },
        })
      ).id;
    };
    await client("actif", "actif", [
      ["resp", "conseiller_principal"],
      ["collegue", "conseiller"],
      ["parti", "gestionnaire"],
    ]);
    await client("souhaite", "souhaite", [["collegue", "conseiller"]]);
    await client("termine", "termine", [["resp", "conseiller_principal"]]);
    await migrator.tache.create({
      data: {
        titre: "Bouclement 2026",
        clientId: c["actif"]!,
        entiteId: fid,
        responsableId: u["resp"]!,
        creeParId: u["resp"]!,
      },
    });
    await migrator.echeance.create({
      data: {
        clientId: c["actif"]!,
        entiteId: fid,
        type: "tva",
        libelle: "Décompte TVA",
        date: new Date("2027-02-28"),
        responsableId: u["resp"]!,
        creeParId: u["resp"]!,
      },
    });
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  let plan: PlanReprise;

  it("à blanc : décide sans rien écrire", async () => {
    plan = await enSysteme((tx) => planifierReprise(tx, CORRESPONDANCE_FICTIVE, DATE_REPRISE));
    expect(plan.mandats.map((m) => [m.nomClient, m.statut])).toEqual([
      ["Client actif", "actif"],
      ["Client souhaite", "en_preparation"],
    ]);
    expect(plan.relationsTerminees).toBe(1);
    expect(plan.aRevoir.map((r) => r.motif)).toEqual([
      "service « astrologie » sans correspondance : non repris",
      "parti Test non repris (inactif ou sans accès à l'entité) : son affectation sera retirée",
      "service « astrologie » sans correspondance : non repris",
      "sans responsable possible : mandat laissé en préparation",
    ]);
    expect(await migrator.mandat.count()).toBe(0);
  });

  it("exécutée : mandats, équipes, prestations, rattachements, affectations", async () => {
    const resultat = await enSysteme((tx) => appliquerReprise(tx, plan));
    expect(resultat.crees).toHaveLength(2);
    expect(resultat.tachesRattachees).toBe(1);
    expect(resultat.echeancesRattachees).toBe(1);

    const mandat = await migrator.mandat.findFirstOrThrow({
      where: { clientId: c["actif"]! },
      include: { membres: true, prestations: true, taches: true, echeances: true },
    });
    expect(mandat.statut).toBe("actif");
    expect(mandat.debut?.toISOString().slice(0, 10)).toBe("2024-03-01");
    expect(mandat.membres.map((m) => m.role).sort()).toEqual(["collaborateur", "responsable"]);
    expect(mandat.prestations.map((p) => p.prestationId)).toEqual([comptabilite]);
    expect(mandat.taches).toHaveLength(1);
    expect(mandat.echeances).toHaveLength(1);
    // Volet TVA, logiciels, assurances, facturation vides : le mandat est « à compléter »,
    // et le filtre en base est d'accord avec la règle.
    expect(aCompleter(mandat)).toEqual(["facturation", "tva", "logiciels", "assurances"]);
    expect(
      await migrator.mandat.count({ where: { AND: [{ id: mandat.id }, FILTRE_A_COMPLETER] } }),
    ).toBe(1);
    // Les affectations suivent l'équipe : le collaborateur inactif en sort.
    expect(
      await migrator.affectation.count({
        where: { clientId: c["actif"]!, utilisateurId: u["parti"]! },
      }),
    ).toBe(0);
    // Journalisé sous l'acteur du script.
    expect(
      await migrator.journalAudit.count({
        where: { ressource: "mandat", ressourceId: mandat.id, acteurLibelle: "test-reprise" },
      }),
    ).toBeGreaterThan(0);
  });

  it("idempotente : une seconde passe ne crée rien", async () => {
    const second = await enSysteme((tx) =>
      planifierReprise(tx, CORRESPONDANCE_FICTIVE, DATE_REPRISE),
    );
    expect(second.mandats).toEqual([]);
    expect(second.dejaRepris).toBe(2);
    expect(second.existants).toEqual({ taches: 0, echeances: 0 });
  });

  it("une nouvelle tâche du client se rattache seule ; un mandat d'un autre client est refusé", async () => {
    const fid = ref.entites.fiduciaire.id;
    const mandat = await migrator.mandat.findFirstOrThrow({ where: { clientId: c["actif"]! } });
    const autre = await migrator.mandat.findFirstOrThrow({ where: { clientId: c["souhaite"]! } });
    const tache = await migrator.tache.create({
      data: {
        titre: "Salaires",
        clientId: c["actif"]!,
        entiteId: fid,
        responsableId: u["resp"]!,
        creeParId: u["resp"]!,
      },
    });
    expect(tache.mandatId).toBe(mandat.id);
    const courtage = await migrator.tache.create({
      data: {
        titre: "Police",
        clientId: c["actif"]!,
        entiteId: ref.entites.courtage.id,
        responsableId: u["resp"]!,
        creeParId: u["resp"]!,
      },
    });
    expect(courtage.mandatId).toBeNull();
    await expect(
      migrator.tache.update({ where: { id: tache.id }, data: { mandatId: autre.id } }),
    ).rejects.toThrow(/même client et de la même entité/);
    // Changer de client recalcule le rattachement.
    const deplacee = await migrator.tache.update({
      where: { id: tache.id },
      data: { clientId: c["souhaite"]! },
    });
    expect(deplacee.mandatId).toBe(autre.id);
  });
});
