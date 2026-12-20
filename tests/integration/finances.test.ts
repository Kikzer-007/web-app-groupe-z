import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { schemaLigneBudget } from "@/lib/finances/regles";
import {
  chargerBudgetMandat,
  chargerBudgets,
  copierBudget,
  enregistrerLigneBudget,
  lire,
  messageBudget,
  supprimerLigneBudget,
} from "@/lib/finances/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 3, étape 3.0 : budgets des mandats, vérifiés en base (qui les lit,
 * qui les tient, prestation du mandat, mandat terminé, module fermé, journal).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-finances" };

async function connecte(utilisateurId: string): Promise<UtilisateurConnecte> {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({
      where: { id: utilisateurId },
      select: { ...SELECTION_DROITS, email: true, prenom: true, nom: true },
    }),
  );
  const inactifs = await migrator.module.findMany({ where: { actif: false } });
  const { roles, entites, permissions, perimetres } = droitsDeFiche(
    fiche,
    inactifs.map((m) => m.code),
  );
  return {
    id: utilisateurId,
    email: fiche.email,
    prenom: fiche.prenom,
    nom: fiche.nom,
    actif: true,
    roles,
    entites,
    permissions,
    libellesRoles: roles,
    perimetres,
    superAdmin: false,
    methodeConnexion: "microsoft",
    doubleAuthentificationAConfigurer: false,
    permissionsSupplementaires: [],
    sessionId: "session-test",
    contexte: { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres },
  };
}

const ligne = (brut: Record<string, string>) => schemaLigneBudget.parse(brut);

/** Écrit sous l'identité de l'utilisateur ; renvoie le message d'erreur éventuel. */
async function ecrire(
  u: UtilisateurConnecte,
  fn: Parameters<typeof lire<unknown>>[1],
): Promise<string | null> {
  return lire(u, fn).then(
    () => null,
    (e: unknown) => messageBudget(e),
  );
}

describe("budgets des mandats", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let mandatId: string;
  let comptabilite: string;
  let bouclement: string;
  let tva: string;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["membre", "fiduciaire"],
      ["courtier", "courtier"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@finances.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    const clientId = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000901", type: "societe", nom: "Menuiserie Fictive SA" },
      })
    ).id;
    const prestation = async (code: string, tarif: string | null) =>
      (
        await migrator.prestation.create({
          data: {
            code,
            libelle: code,
            entiteId: ref.entites.fiduciaire.id,
            tarifHoraireVente: tarif,
          },
        })
      ).id;
    comptabilite = await prestation("comptabilite", "150.00");
    bouclement = await prestation("bouclement", "180.00");
    tva = await prestation("tva", null);
    mandatId = (
      await migrator.mandat.create({
        data: {
          clientId,
          entiteId: ref.entites.fiduciaire.id,
          modeFacturation: "forfait",
          membres: {
            create: [
              { utilisateurId: u.resp!.id, role: "responsable" },
              { utilisateurId: u.membre!.id, role: "collaborateur" },
            ],
          },
          prestations: {
            create: [{ prestationId: comptabilite }, { prestationId: bouclement }],
          },
        },
      })
    ).id;
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("le responsable tient le budget ; un membre ne le voit ni ne l'écrit", async () => {
    expect(
      await ecrire(u.resp!, (tx) =>
        enregistrerLigneBudget(
          tx,
          ligne({
            mandatId,
            annee: "2026",
            prestationId: comptabilite,
            heures: "40",
            montant: "6'000",
          }),
        ),
      ),
    ).toBeNull();
    const budget = await lire(u.resp!, (tx) => chargerBudgetMandat(tx, mandatId, 2026));
    expect(budget.lignes).toHaveLength(1);
    expect(budget.lignes[0]).toMatchObject({ minutes: 2400 });
    expect(budget.lignes[0]!.montant?.toString()).toBe("6000");
    expect(budget.lignes[0]!.modifiePar?.prenom).toBe("resp");
    // Le membre voit le mandat, pas son budget, et ne peut pas en ajouter.
    expect(await lire(u.membre!, (tx) => tx.budgetMandat.count())).toBe(0);
    expect(
      await ecrire(u.membre!, (tx) =>
        enregistrerLigneBudget(
          tx,
          ligne({ mandatId, annee: "2026", prestationId: bouclement, heures: "10" }),
        ),
      ),
    ).toMatch(/Modification refusée/);
    // Un courtier ne voit rien.
    expect(await lire(u.courtier!, (tx) => tx.budgetMandat.count())).toBe(0);
  });

  it("la direction lit et modifie tous les budgets ; la liste et le total suivent", async () => {
    const [premiere] = (await lire(u.direction!, (tx) => chargerBudgetMandat(tx, mandatId, 2026)))
      .lignes;
    expect(
      await ecrire(u.direction!, (tx) =>
        enregistrerLigneBudget(
          tx,
          ligne({
            id: premiere!.id,
            mandatId,
            annee: "2026",
            prestationId: comptabilite,
            heures: "42,5",
            montant: "6000",
            tarifHoraire: "140",
          }),
        ),
      ),
    ).toBeNull();
    expect(
      await ecrire(u.direction!, (tx) =>
        enregistrerLigneBudget(tx, ligne({ mandatId, annee: "2026", montant: "500" })),
      ),
    ).toBeNull();
    const liste = await lire(u.direction!, (tx) => chargerBudgets(tx, { annee: 2026 }, 100));
    expect(liste.map((l) => [l.prestation?.code ?? null, l.minutes])).toEqual(
      expect.arrayContaining([
        ["comptabilite", 2550],
        [null, null],
      ]),
    );
    expect(liste.find((l) => l.prestation)?.tarifHoraire?.toString()).toBe("140");
    // Le responsable voit la ligne modifiée par la direction.
    expect(await lire(u.resp!, (tx) => tx.budgetMandat.count())).toBe(2);
  });

  it("refuse une prestation hors du mandat, un doublon et un montant illisible", async () => {
    expect(
      await ecrire(u.resp!, (tx) =>
        enregistrerLigneBudget(
          tx,
          ligne({ mandatId, annee: "2026", prestationId: tva, heures: "5" }),
        ),
      ),
    ).toBe("Cette prestation ne fait pas partie du mandat.");
    expect(
      await ecrire(u.resp!, (tx) =>
        enregistrerLigneBudget(
          tx,
          ligne({ mandatId, annee: "2026", prestationId: comptabilite, heures: "5" }),
        ),
      ),
    ).toBe("Cette prestation a déjà une ligne de budget pour cette année.");
    expect(schemaLigneBudget.safeParse({ mandatId, annee: "2026", heures: "1,1" }).success).toBe(
      false,
    );
    expect(schemaLigneBudget.safeParse({ mandatId, annee: "2026" }).success).toBe(false);
  });

  it("reprend un budget d'une année sur l'autre, sans doublon", async () => {
    expect(await lire(u.resp!, (tx) => copierBudget(tx, mandatId, 2026, 2027))).toBe(2);
    expect(await lire(u.resp!, (tx) => copierBudget(tx, mandatId, 2026, 2027))).toBe(0);
    const budget = await lire(u.resp!, (tx) => chargerBudgetMandat(tx, mandatId, 2027));
    expect(budget.lignes).toHaveLength(2);
    expect(budget.anneesBudgetees).toEqual([2027, 2026]);
    // Un membre ne reprend rien.
    expect(await ecrire(u.membre!, (tx) => copierBudget(tx, mandatId, 2026, 2028))).toBeNull();
    expect(await lire(u.resp!, (tx) => tx.budgetMandat.count({ where: { annee: 2028 } }))).toBe(0);
  });

  it("le journal garde qui a changé quelle ligne, sans le montant", async () => {
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "budget_mandat" },
      orderBy: { horodatage: "asc" },
    });
    expect(journal.length).toBeGreaterThan(0);
    const texte = JSON.stringify(journal.map((j) => [j.avant, j.apres]));
    expect(texte).not.toContain("6000");
    expect(texte).toContain("(masqué)");
    expect(journal.every((j) => j.clientId !== null)).toBe(true);
  });

  it("un mandat terminé est figé ; un module fermé cache et refuse tout", async () => {
    const [ligne2027] = (await lire(u.resp!, (tx) => chargerBudgetMandat(tx, mandatId, 2027)))
      .lignes;
    await migrator.module.update({ where: { code: "finances" }, data: { actif: false } });
    try {
      const direction = await connecte(u.direction!.id);
      expect(direction.permissions.filter((p) => p.startsWith("budget."))).toEqual([]);
      expect(await lire(direction, (tx) => tx.budgetMandat.count())).toBe(0);
      expect(await lire(u.resp!, (tx) => tx.budgetMandat.count())).toBe(0);
      expect(
        await ecrire(u.resp!, (tx) =>
          enregistrerLigneBudget(tx, ligne({ mandatId, annee: "2029", montant: "100" })),
        ),
      ).toMatch(/Modification refusée/);
    } finally {
      await migrator.module.update({ where: { code: "finances" }, data: { actif: true } });
    }
    await transactionPour(systeme, (tx) =>
      tx.mandat.update({
        where: { id: mandatId },
        data: {
          statut: "termine",
          fin: new Date("2026-12-31T00:00:00Z"),
          motifStatut: "Fin du mandat (test)",
        },
      }),
    );
    expect(
      await ecrire(u.resp!, (tx) => supprimerLigneBudget(tx, ligne2027!.id, mandatId)),
    ).toMatch(/Modification refusée/);
    expect(await lire(u.resp!, (tx) => tx.budgetMandat.count())).toBe(4);
    // La lecture reste possible pour le responsable et la direction.
    expect(await dbPour(u.direction!.contexte).budgetMandat.count()).toBe(4);
  });
});
