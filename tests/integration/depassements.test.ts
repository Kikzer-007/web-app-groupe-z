import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import {
  chargerAlertesMandats,
  chargerMesDepassements,
  chargerReglageSeuils,
  enregistrerSeuils,
  lire,
  messageSeuils,
  verifierDepassements,
} from "@/lib/finances/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 3, étape 3.4 : dépassements. Le cron note chaque seuil franchi une
 * seule fois par mandat, année et seuil, et crée la tâche au responsable ;
 * la direction règle les seuils ; la base refuse un réglage incohérent.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-depassements" };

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

describe("dépassements de budget", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let mandatId: string;
  let clientId: string;
  let entiteId: string;
  const JOUR = new Date("2026-06-15T06:00:00Z");

  const heures = (minutes: number, date: string) =>
    transactionPour(systeme, (tx) =>
      tx.saisieTemps.create({
        data: {
          utilisateurId: u.resp!.id,
          date: new Date(`${date}T00:00:00Z`),
          minutes,
          entiteId,
          clientId,
          mandatId,
          facturable: true,
          statut: "valide",
        },
      }),
    );

  const seuilsDeDepart = () =>
    migrator.$executeRaw`UPDATE seuil_budget SET pourcent = CASE code WHEN 'avertissement' THEN 80 ELSE 100 END, creer_tache = true`;

  beforeAll(async () => {
    await viderTables();
    await seuilsDeDepart();
    const ref = await insererReferentiels();
    entiteId = ref.entites.fiduciaire.id;
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["membre", "fiduciaire"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@depassements.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    clientId = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000904", type: "societe", nom: "Imprimerie Fictive SA" },
      })
    ).id;
    mandatId = (
      await migrator.mandat.create({
        data: {
          clientId,
          entiteId,
          modeFacturation: "forfait",
          membres: {
            create: [
              { utilisateurId: u.resp!.id, role: "responsable" },
              { utilisateurId: u.membre!.id, role: "collaborateur" },
            ],
          },
        },
      })
    ).id;
    // Budget 2026 : 10 heures, tout le mandat.
    await migrator.budgetMandat.create({ data: { mandatId, annee: 2026, minutes: 600 } });
  });

  afterAll(async () => {
    await seuilsDeDepart();
    await viderTables();
    await fermer();
  });

  it("sous le seuil : rien ; à 80 % : une alerte et une tâche au responsable, une seule fois", async () => {
    await heures(420, "2026-03-02");
    expect(await verifierDepassements({ aujourdhui: JOUR })).toMatchObject({
      alertes: 0,
      taches: 0,
    });
    await heures(60, "2026-03-03");
    expect(await verifierDepassements({ aujourdhui: JOUR })).toMatchObject({
      alertes: 1,
      taches: 1,
      erreurs: [],
    });
    // Relancé : rien de nouveau.
    expect(await verifierDepassements({ aujourdhui: JOUR })).toMatchObject({
      alertes: 0,
      taches: 0,
    });
    const taches = await migrator.tache.findMany({ where: { mandatId } });
    expect(taches).toHaveLength(1);
    expect(taches[0]).toMatchObject({ responsableId: u.resp!.id, priorite: "normale" });
    expect(taches[0]!.titre).toMatch(/^Budget 2026 à 80 % : mandat M-/);
    expect(taches[0]!.echeance?.toISOString().slice(0, 10)).toBe("2026-06-22");
  });

  it("au-delà de 100 % : la tâche du dépassement, prioritaire ; le responsable voit ses mandats, un membre non", async () => {
    await heures(240, "2026-03-04");
    expect(await verifierDepassements({ aujourdhui: JOUR })).toMatchObject({
      alertes: 1,
      taches: 1,
    });
    const taches = await migrator.tache.findMany({
      where: { mandatId },
      orderBy: { createdAt: "asc" },
    });
    expect(taches.map((t) => t.priorite)).toEqual(["normale", "haute"]);
    const miens = await lire(u.resp!, (tx) => chargerMesDepassements(tx, u.resp!.id, 2026));
    expect(miens).toHaveLength(1);
    expect(miens[0]).toMatchObject({ seuil: "depassement", mesure: "heures" });
    expect(Number(miens[0]!.part.toString())).toBe(1.2);
    expect(await lire(u.membre!, (tx) => tx.alerteBudget.count())).toBe(0);
    const pastilles = await lire(u.direction!, (tx) => chargerAlertesMandats(tx, [mandatId], 2026));
    expect(pastilles.get(mandatId)).toBe("depassement");
    // Personne n'écrit une alerte à la main.
    await expect(
      lire(u.direction!, (tx) =>
        tx.alerteBudget.create({
          data: { mandatId, annee: 2025, seuil: "avertissement", mesure: "heures", part: "0.9" },
        }),
      ),
    ).rejects.toThrow();
  });

  it("la direction règle les seuils ; la base refuse l'avertissement au-dessus du dépassement", async () => {
    const ecrire = (qui: UtilisateurConnecte, s: Parameters<typeof enregistrerSeuils>[1]) =>
      lire(qui, (tx) => enregistrerSeuils(tx, s)).then(
        () => null,
        (e: unknown) => messageSeuils(e),
      );
    expect(
      await ecrire(u.direction!, {
        avertissement: 90,
        depassement: 120,
        tacheAvertissement: false,
        tacheDepassement: true,
      }),
    ).toBeNull();
    expect(await lire(u.direction!, (tx) => chargerReglageSeuils(tx))).toEqual({
      avertissement: 0.9,
      depassement: 1.2,
      taches: { avertissement: false, depassement: true },
    });
    // Redescendre les deux seuils : l'ordre d'écriture évite le croisement.
    expect(
      await ecrire(u.direction!, {
        avertissement: 70,
        depassement: 85,
        tacheAvertissement: true,
        tacheDepassement: true,
      }),
    ).toBeNull();
    await expect(
      lire(u.direction!, (tx) =>
        tx.seuilBudget.update({ where: { code: "avertissement" }, data: { pourcent: 95 } }),
      ),
    ).rejects.toThrow(/sous le dépassement/);
    expect(
      await ecrire(u.resp!, {
        avertissement: 50,
        depassement: 60,
        tacheAvertissement: true,
        tacheDepassement: true,
      }),
    ).toBe("Modification refusée : seule la direction règle les seuils.");
    const journal = await migrator.journalAudit.findMany({ where: { ressource: "seuil_budget" } });
    expect(journal.length).toBeGreaterThanOrEqual(4);
  });
});
