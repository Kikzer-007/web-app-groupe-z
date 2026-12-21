import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { taux } from "@/lib/capacite/regles";
import {
  chargerCapacite,
  chargerDetailSemaine,
  chargerGrille,
  chargerMaCapacite,
  chargerSeuilsCharge,
  enregistrerSeuilsCharge,
  messageJourFerie,
  messageSeuilsCharge,
  peutVoirGrille,
  preremplirJoursFeries,
} from "@/lib/capacite/service";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 4, étape 4.0 : capacité. La base calcule, par personne et par
 * semaine, la capacité (contrat, jours fériés du canton, absences), les
 * heures saisies et la charge prévue ; elle décide qui voit qui.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-capacite" };

const lire = <T>(u: UtilisateurConnecte, fn: Parameters<typeof transactionPour<T>>[1]) =>
  transactionPour(u.contexte, fn);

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

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const LUNDI = d("2026-03-02");
const DIMANCHE = d("2026-03-08");

describe("capacité", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let clientId: string;
  let entiteId: string;

  beforeAll(async () => {
    await viderTables();
    await migrator.jourFerie.deleteMany();
    const ref = await insererReferentiels();
    entiteId = ref.entites.fiduciaire.id;
    await migrator.entite.update({ where: { id: entiteId }, data: { canton: "VD" } });
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["membre", "fiduciaire"],
      ["collegue", "fiduciaire"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@capacite.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    const equipe = await migrator.equipe.create({
      data: { entiteId, libelle: "Comptabilité (test)", responsableId: u.resp!.id },
    });
    const membre = await migrator.collaborateur.update({
      where: { utilisateurId: u.membre!.id },
      data: { equipeId: equipe.id },
    });
    await migrator.collaborateurContrat.create({
      data: {
        collaborateurId: membre.id,
        dateEntree: d("2025-01-01"),
        tauxActivite: 100,
        heuresHebdo: "40",
      },
    });
    // Mardi férié vaudois, mercredi férié pour tous, jeudi férié genevois
    // (ne compte pas : l'entité travaille dans le canton de Vaud).
    await migrator.jourFerie.createMany({
      data: [
        { date: d("2026-03-03"), libelle: "Férié vaudois (test)", canton: "VD" },
        { date: d("2026-03-04"), libelle: "Férié commun (test)", canton: null },
        { date: d("2026-03-05"), libelle: "Férié genevois (test)", canton: "GE" },
      ],
    });
    // Jeudi : absent la moitié du jour.
    await migrator.absence.create({
      data: {
        collaborateurId: membre.id,
        du: d("2026-03-05"),
        au: d("2026-03-05"),
        taux: 50,
        type: "formation",
      },
    });
    clientId = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000905", type: "societe", nom: "Menuiserie Fictive SA" },
      })
    ).id;
    const formation = await migrator.activiteInterne.findUniqueOrThrow({
      where: { code: "formation" },
    });
    await transactionPour(systeme, (tx) =>
      tx.saisieTemps.createMany({
        data: [
          {
            date: d("2026-03-02"),
            minutes: 240,
            clientId,
            facturable: true,
            statut: "valide" as const,
          },
          {
            date: d("2026-03-02"),
            minutes: 60,
            activiteId: formation.id,
            statut: "soumis" as const,
          },
          {
            date: d("2026-03-06"),
            minutes: 120,
            clientId,
            facturable: true,
            statut: "refuse" as const,
            motifRefus: "Doublon",
          },
          {
            date: d("2026-03-05"),
            minutes: 60,
            clientId,
            facturable: true,
            statut: "brouillon" as const,
          },
        ].map((s) => ({ ...s, utilisateurId: u.membre!.id, entiteId })),
      }),
    );
    await migrator.tache.createMany({
      data: [
        { echeance: d("2026-03-06"), dureePrevueMinutes: 600, statut: "a_faire" as const },
        { echeance: d("2026-03-05"), dureePrevueMinutes: null, statut: "en_cours" as const },
        { echeance: d("2026-03-06"), dureePrevueMinutes: 300, statut: "terminee" as const },
      ].map((t, i) => ({
        ...t,
        titre: `Tâche ${i + 1} (test)`,
        entiteId,
        responsableId: u.membre!.id,
        creeParId: u.resp!.id,
      })),
    });
  });

  afterAll(async () => {
    for (const [code, pourcent] of [
      ["surcharge", 110],
      ["sous_occupation", 60],
      ["cible_productif", 75],
    ] as const) {
      await migrator.seuilCharge.update({ where: { code }, data: { pourcent } });
    }
    await migrator.jourFerie.deleteMany();
    await viderTables();
    await fermer();
  });

  it("capacité : contrat, jours fériés du canton et absences ; heures et charge prévue", async () => {
    const [s] = await lire(u.membre!, (tx) => chargerCapacite(tx, [u.membre!.id], LUNDI, DIMANCHE));
    expect(s).toMatchObject({
      utilisateurId: u.membre!.id,
      // Lundi 480 + jeudi 240 + vendredi 480.
      capacite: 1200,
      feries: 960,
      absences: 240,
      clientsValides: 240,
      // Brouillon compté, refusé exclu.
      clientsAutres: 60,
      interneValides: 0,
      interneAutres: 60,
      // La tâche terminée ne compte pas ; celle sans temps prévu est signalée.
      prevues: 600,
      tachesSansPrevision: 1,
    });
    expect(s!.semaine.toISOString().slice(0, 10)).toBe("2026-03-02");
    expect(taux(s!, { valideesSeules: true })).toEqual({
      occupation: 0.2,
      productif: 0.2,
      charge: 0.5,
    });
    expect(taux(s!, { valideesSeules: false }).occupation).toBe(0.3);
    // nLPD (plan § 9, recette du lot 4) : aucun calcul ne rend le type d'une absence.
    const colonnes = await migrator.$queryRaw<{ fonction: string; colonne: string }[]>`
      SELECT p.proname AS fonction, a AS colonne
      FROM pg_proc p, unnest(p.proargnames) a
      WHERE p.proname IN ('app_capacite', 'app_capacite_calcul', 'app_disponibilite',
                          'app_indicateurs_cockpit')`;
    expect(colonnes.length).toBeGreaterThan(0);
    expect(colonnes.filter((c) => /type|motif/i.test(c.colonne))).toEqual([]);
    expect(JSON.stringify(s)).not.toMatch(/formation/i);
  });

  it("qui voit qui : soi-même, le responsable d'équipe, la direction ; pas un collègue", async () => {
    const voit = async (qui: UtilisateurConnecte) =>
      (await lire(qui, (tx) => chargerCapacite(tx, [u.membre!.id], LUNDI, DIMANCHE))).length;
    expect(await voit(u.resp!)).toBe(1);
    expect(await voit(u.direction!)).toBe(1);
    expect(await voit(u.collegue!)).toBe(0);
    // Sans contrat, une capacité nulle, mais une ligne quand même.
    const [moi] = await lire(u.collegue!, (tx) =>
      chargerCapacite(tx, [u.collegue!.id], LUNDI, DIMANCHE),
    );
    expect(moi?.capacite).toBe(0);
  });

  it("module fermé : ni capacité ni carte, même pour la direction", async () => {
    await migrator.module.update({ where: { code: "cockpit" }, data: { actif: false } });
    try {
      const direction = await connecte(u.direction!.id);
      expect(
        await lire(direction, (tx) => chargerCapacite(tx, [u.membre!.id], LUNDI, DIMANCHE)),
      ).toEqual([]);
      const membre = await connecte(u.membre!.id);
      expect(
        await lire(membre, (tx) => chargerMaCapacite(tx, u.membre!.id, d("2026-03-04"))),
      ).toBeNull();
    } finally {
      await migrator.module.update({ where: { code: "cockpit" }, data: { actif: true } });
    }
  });

  it("ma capacité : la semaine, le mois, les prochains jours non travaillés", async () => {
    const ma = await lire(u.membre!, (tx) => chargerMaCapacite(tx, u.membre!.id, d("2026-03-04")));
    expect(ma).not.toBeNull();
    expect(ma!.sansContrat).toBe(false);
    expect(ma!.semaine).toMatchObject({ capacite: 1200, clientsValides: 240, prevues: 600 });
    expect(ma!.mois.capacite).toBeGreaterThan(1200);
    expect(ma!.seuils).toEqual({ surcharge: 1.1, sousOccupation: 0.6, cibleProductif: 0.75 });
    expect(ma!.prochains.map((p) => p.libelle)).toEqual(["Férié commun (test)", "Absence"]);
  });

  it("jours fériés : la direction les tient, un fiduciaire non ; préremplir ne double rien", async () => {
    await lire(u.direction!, (tx) =>
      tx.jourFerie.create({
        data: { date: d("2026-12-31"), libelle: "Saint-Sylvestre (test)", canton: "VD" },
      }),
    );
    const doublon = await lire(u.direction!, (tx) =>
      tx.jourFerie.create({ data: { date: d("2026-12-31"), libelle: "Encore", canton: "VD" } }),
    ).then(
      () => null,
      (e: unknown) => messageJourFerie(e),
    );
    expect(doublon).toBe("Ce jour férié existe déjà pour ce canton.");
    await expect(
      lire(u.membre!, (tx) =>
        tx.jourFerie.create({ data: { date: d("2026-12-30"), libelle: "Non", canton: "VD" } }),
      ),
    ).rejects.toThrow();
    expect(await lire(u.direction!, (tx) => preremplirJoursFeries(tx, 2027))).toBe(9);
    expect(await lire(u.direction!, (tx) => preremplirJoursFeries(tx, 2027))).toBe(0);
    const journal = await migrator.journalAudit.count({ where: { ressource: "jour_ferie" } });
    expect(journal).toBeGreaterThanOrEqual(10);
  });

  it("seuils de charge : la sous-occupation reste sous la surcharge ; la direction seule les règle", async () => {
    expect(await lire(u.direction!, (tx) => chargerSeuilsCharge(tx))).toMatchObject({
      surcharge: 1.1,
    });
    await expect(
      lire(u.direction!, (tx) =>
        tx.seuilCharge.update({ where: { code: "sous_occupation" }, data: { pourcent: 120 } }),
      ),
    ).rejects.toThrow(/sous la surcharge/);
    const { count } = await lire(u.membre!, (tx) =>
      tx.seuilCharge.updateMany({ where: { code: "cible_productif" }, data: { pourcent: 50 } }),
    );
    expect(count).toBe(0);
  });

  it("grille : la direction voit tout le monde, le responsable son équipe, un collègue rien", async () => {
    const voir = (qui: UtilisateurConnecte) =>
      lire(qui, (tx) => peutVoirGrille(tx, qui.id, qui.permissions));
    expect(await voir(u.direction!)).toBe(true);
    expect(await voir(u.resp!)).toBe(true);
    expect(await voir(u.collegue!)).toBe(false);

    const filtres = { debut: LUNDI };
    const aujourdhui = d("2026-03-20");
    const direction = await lire(u.direction!, (tx) => chargerGrille(tx, filtres, aujourdhui));
    const membre = direction.lignes.find((l) => l.utilisateurId === u.membre!.id);
    expect(membre?.equipe).toBe("Comptabilité (test)");
    expect(membre?.semaines.get("2026-03-02")).toMatchObject({ capacite: 1200, prevues: 600 });
    expect(membre?.semaines.size).toBe(12);
    expect(direction.lignes.map((l) => l.utilisateurId)).toContain(u.collegue!.id);

    const resp = await lire(u.resp!, (tx) => chargerGrille(tx, filtres, aujourdhui));
    const vus = resp.lignes.map((l) => l.utilisateurId);
    expect(vus).toContain(u.membre!.id);
    expect(vus).not.toContain(u.collegue!.id);

    // Filtre d'équipe et détail d'une case : sommes et tâches ouvertes de la semaine.
    const equipe = await migrator.equipe.findFirstOrThrow({
      where: { libelle: "Comptabilité (test)" },
    });
    const filtree = await lire(u.direction!, (tx) =>
      chargerGrille(tx, { debut: LUNDI, equipe: equipe.id }, aujourdhui),
    );
    expect(filtree.lignes.map((l) => l.utilisateurId)).toEqual([u.membre!.id]);
    const detail = await lire(u.direction!, (tx) => chargerDetailSemaine(tx, u.membre!.id, LUNDI));
    expect(detail?.sommes.absences).toBe(240);
    // Les tâches sans client restent à leur responsable : la direction n'en voit que la charge.
    expect(detail?.taches).toHaveLength(0);
    expect(detail?.nonListees).toBe(600);
    const siennes = await lire(u.membre!, (tx) => chargerDetailSemaine(tx, u.membre!.id, LUNDI));
    expect(siennes?.taches).toHaveLength(2);
    expect(siennes?.nonListees).toBe(0);
    expect(
      await lire(u.collegue!, (tx) => chargerDetailSemaine(tx, u.membre!.id, LUNDI)),
    ).toBeNull();
  });

  it("seuils : la direction les règle dans les deux sens ; un fiduciaire est refusé", async () => {
    await lire(u.direction!, (tx) =>
      enregistrerSeuilsCharge(tx, { surcharge: 130, sousOccupation: 120, cibleProductif: 80 }),
    );
    expect(await lire(u.direction!, (tx) => chargerSeuilsCharge(tx))).toEqual({
      surcharge: 1.3,
      sousOccupation: 1.2,
      cibleProductif: 0.8,
    });
    await lire(u.direction!, (tx) =>
      enregistrerSeuilsCharge(tx, { surcharge: 110, sousOccupation: 60, cibleProductif: 75 }),
    );
    expect(await lire(u.direction!, (tx) => chargerSeuilsCharge(tx))).toEqual({
      surcharge: 1.1,
      sousOccupation: 0.6,
      cibleProductif: 0.75,
    });
    const refus = await lire(u.membre!, (tx) =>
      enregistrerSeuilsCharge(tx, { surcharge: 120, sousOccupation: 50, cibleProductif: 70 }),
    ).catch((e: unknown) => messageSeuilsCharge(e));
    expect(refus).toBe("Modification refusée : seule la direction règle les seuils.");
    const journal = await migrator.journalAudit.count({ where: { ressource: "seuil_charge" } });
    expect(journal).toBeGreaterThanOrEqual(6);
  });
});
