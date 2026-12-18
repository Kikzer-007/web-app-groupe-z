import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import {
  annulerProcessus,
  chargerAvancement,
  enregistrerEtape,
  enregistrerModele,
  lancerProcessus,
  lancerProcessusAutomatiques,
  lire,
  previsualiserLancement,
} from "@/lib/processus/service";
import { changerStatutTache } from "@/lib/taches/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 2, étape 2.3 : modèles de processus et lancement sur un mandat,
 * vérifiés en base (droits, dépendances, boucles, doublons, avancement).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-processus" };

async function connecte(utilisateurId: string): Promise<UtilisateurConnecte> {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({
      where: { id: utilisateurId },
      select: { ...SELECTION_DROITS, email: true, prenom: true, nom: true },
    }),
  );
  const { roles, entites, permissions, perimetres } = droitsDeFiche(fiche, []);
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

function id(r: { ok: true; id: string } | { ok: false; erreur: string }): string {
  if (!r.ok) throw new Error(r.erreur);
  return r.id;
}

describe("processus", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const u: Record<string, UtilisateurConnecte> = {};
  let mandatId: string;
  let modeleId: string;
  const etapes: string[] = [];

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["gest", "fiduciaire"],
      ["externe", "fiduciaire"],
      ["courtier", "courtier"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@processus.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    const prestation = (code: string) =>
      migrator.prestation.create({
        data: { code, libelle: code, entiteId: ref.entites.fiduciaire.id },
      });
    const bouclement = await prestation("bouclement");
    const fiscal = await prestation("conseil_fiscal");
    const client = await migrator.client.create({
      data: { numeroGroupe: "Z-000701", type: "societe", nom: "Fromagerie Fictive SA" },
    });
    mandatId = (
      await migrator.mandat.create({
        data: {
          clientId: client.id,
          entiteId: ref.entites.fiduciaire.id,
          membres: {
            create: [
              { utilisateurId: u.resp!.id, role: "responsable" },
              { utilisateurId: u.gest!.id, role: "gestionnaire" },
            ],
          },
          prestations: {
            create: [
              { prestationId: bouclement.id, realisePar: "nous" },
              { prestationId: fiscal.id, realisePar: "client" },
            ],
          },
        },
      })
    ).id;
    await migrator.mandat.update({
      where: { id: mandatId },
      data: { statut: "actif", debut: new Date("2026-01-01") },
    });

    // Modèle : 1 → 2 → 3 (fiscal, ignorée) → 4.
    modeleId = id(
      await enregistrerModele(u.direction!, {
        entite: "fiduciaire",
        libelle: "Bouclement (test)",
        recurrence: "annuelle",
        lancement: "manuel",
        prestationId: bouclement.id,
        actif: true,
      }),
    );
    const etape = async (ordre: number, extra: object = {}) =>
      id(
        await enregistrerEtape(u.direction!, {
          modeleId,
          ordre,
          titre: `Étape ${ordre}`,
          delaiJours: 2,
          dependDe: ordre > 1 ? [etapes[ordre - 2]!] : [],
          ...extra,
        }),
      );
    etapes.push(await etape(1, { role: "gestionnaire", dureePrevue: 120 }));
    etapes.push(await etape(2, { role: "controleur" }));
    etapes.push(await etape(3, { prestationId: fiscal.id }));
    etapes.push(await etape(4));
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("seule la direction tient les modèles ; la base refuse une boucle entre étapes", async () => {
    await expect(
      enregistrerModele(u.resp!, {
        entite: "fiduciaire",
        libelle: "Modèle interdit",
        recurrence: "aucune",
        lancement: "manuel",
        actif: true,
      }),
    ).rejects.toThrow();
    const boucle = await enregistrerEtape(u.direction!, {
      modeleId,
      etapeId: etapes[0]!,
      ordre: 1,
      titre: "Étape 1",
      role: "gestionnaire",
      delaiJours: 2,
      dependDe: [etapes[3]!],
    });
    expect(boucle).toEqual({
      ok: false,
      erreur: "Cette dépendance créerait une boucle entre les étapes.",
    });
    // Le refus annule toute la modification : l'étape garde son rôle.
    const intacte = await migrator.modeleEtape.findUniqueOrThrow({ where: { id: etapes[0]! } });
    expect(intacte.role).toBe("gestionnaire");
  });

  it("un membre lance le processus : tâches confiées par rôle, enchaînées, l'étape non réalisée sautée", async () => {
    const apercu = await lire(u.resp!, (tx) =>
      previsualiserLancement(tx, u.resp!, { mandatId, modeleId, periode: "2026" }),
    );
    expect(apercu.ok && apercu.plan.ignorees.map((e) => e.titre)).toEqual(["Étape 3"]);

    const processusId = id(await lancerProcessus(u.resp!, { mandatId, modeleId, periode: "2026" }));
    const taches = await migrator.tache.findMany({
      where: { processusId },
      include: { bloqueePar: true, etape: true },
      orderBy: { etape: { ordre: "asc" } },
    });
    expect(taches.map((t) => [t.etape?.ordre, t.statut, t.responsableId])).toEqual([
      [1, "a_faire", u.gest!.id],
      [2, "en_attente", u.resp!.id], // pas de contrôleur : le responsable
      [4, "en_attente", u.resp!.id],
    ]);
    expect(taches[0]!.echeance).not.toBeNull();
    expect(taches[0]!.dureePrevueMinutes).toBe(120);
    expect(taches[0]!.mandatId).toBe(mandatId);
    // L'étape 4 attend l'étape 2 (la 3 sautée).
    expect(taches[2]!.bloqueePar.map((d) => d.bloqueeParId)).toEqual([taches[1]!.id]);

    // Pas deux fois la même période.
    expect(await lancerProcessus(u.resp!, { mandatId, modeleId, periode: "2026" })).toMatchObject({
      ok: false,
    });
    // Une période qui ne correspond pas au rythme du modèle.
    expect(
      await lancerProcessus(u.resp!, { mandatId, modeleId, periode: "2026-T1" }),
    ).toMatchObject({ ok: false, erreur: "Période invalide pour ce modèle." });

    // Le processus se termine avec sa dernière tâche.
    for (const t of taches) {
      const responsable = t.responsableId === u.gest!.id ? u.gest! : u.resp!;
      expect(
        await changerStatutTache(responsable, { tacheId: t.id, statut: "terminee" }),
      ).toMatchObject({ ok: true });
    }
    const fini = await migrator.processus.findUniqueOrThrow({ where: { id: processusId } });
    expect(fini.statut).toBe("termine");
    expect(fini.termineLe).not.toBeNull();
  });

  it("hors de l'équipe du mandat, on ne lance pas ; l'annulation clôt les tâches ouvertes", async () => {
    expect(
      await lancerProcessus(u.externe!, { mandatId, modeleId, periode: "2025" }),
    ).toMatchObject({ ok: false });
    expect(await migrator.processus.count({ where: { periode: "2025" } })).toBe(0);

    const processusId = id(await lancerProcessus(u.gest!, { mandatId, modeleId, periode: "2025" }));
    expect(await annulerProcessus(u.externe!, processusId)).toMatchObject({ ok: false });
    expect(await annulerProcessus(u.gest!, processusId)).toMatchObject({ ok: true });
    const statuts = await migrator.tache.findMany({
      where: { processusId },
      select: { statut: true },
    });
    expect(new Set(statuts.map((t) => t.statut))).toEqual(new Set(["annulee"]));
    const annule = await migrator.processus.findUniqueOrThrow({ where: { id: processusId } });
    expect(annule.statut).toBe("annule");
  });

  it("le cron lance la période écoulée une seule fois, sur les mandats qui ont la prestation", async () => {
    // Un lancement automatique sans prestation liée est refusé en base.
    await expect(
      migrator.modeleProcessus.create({
        data: {
          entiteId: ref.entites.fiduciaire.id,
          libelle: "Automatique sans prestation",
          recurrence: "mensuelle",
          lancement: "debut_periode",
        },
      }),
    ).rejects.toThrow(/modele_processus_lancement_auto/);

    // Un second mandat où le client fait lui-même son bouclement : pas concerné.
    const modele = await migrator.modeleProcessus.findUniqueOrThrow({ where: { id: modeleId } });
    const autreClient = await migrator.client.create({
      data: { numeroGroupe: "Z-000702", type: "societe", nom: "Laiterie Fictive Sàrl" },
    });
    const autreMandat = await migrator.mandat.create({
      data: {
        clientId: autreClient.id,
        entiteId: ref.entites.fiduciaire.id,
        membres: { create: { utilisateurId: u.resp!.id, role: "responsable" } },
        prestations: { create: { prestationId: modele.prestationId!, realisePar: "client" } },
      },
    });
    await migrator.mandat.update({
      where: { id: autreMandat.id },
      data: { statut: "actif", debut: new Date("2026-01-01") },
    });
    await migrator.modeleProcessus.update({
      where: { id: modeleId },
      data: { lancement: "fin_periode" },
    });

    const aujourdhui = new Date("2028-01-05T00:00:00Z");
    const premier = await lancerProcessusAutomatiques({ aujourdhui });
    expect(premier).toEqual({ lances: 1, ignores: 0, erreurs: [] });
    const lance = await migrator.processus.findFirstOrThrow({
      where: { modeleId, periode: "2027" },
      include: { taches: true },
    });
    expect(lance.mandatId).toBe(mandatId);
    expect(lance.automatique).toBe(true);
    expect(lance.lanceParId).toBeNull();
    expect(lance.taches).toHaveLength(3);
    expect(lance.taches.every((t) => t.creeParId === null)).toBe(true);

    // Rejoué : rien de plus. Hors de la fenêtre d'un mois : rien non plus.
    expect(await lancerProcessusAutomatiques({ aujourdhui })).toEqual({
      lances: 0,
      ignores: 0,
      erreurs: [],
    });
    expect(
      await lancerProcessusAutomatiques({ aujourdhui: new Date("2028-03-01T00:00:00Z") }),
    ).toMatchObject({ lances: 0 });

    // L'avancement : une ligne par processus en cours, l'étape non prévue marquée.
    const lignes = await lire(u.resp!, (tx) =>
      chargerAvancement(tx, modeleId, { periode: "2027" }, { aujourdhui }),
    );
    expect(lignes).toHaveLength(1);
    expect(lignes[0]!.etats.get(etapes[0]!)).toBe("a_faire");
    expect(lignes[0]!.etats.get(etapes[1]!)).toBe("en_attente");
    expect(lignes[0]!.etats.has(etapes[2]!)).toBe(false);
    // Visible avec le mandat (un collègue fiduciaire le lit), jamais depuis une autre entité.
    expect(
      await lire(u.externe!, (tx) =>
        chargerAvancement(tx, modeleId, { periode: "2027" }, { aujourdhui }),
      ),
    ).toHaveLength(1);
    expect(
      await lire(u.courtier!, (tx) =>
        chargerAvancement(tx, modeleId, { periode: "2027" }, { aujourdhui }),
      ),
    ).toHaveLength(0);
  });
});
