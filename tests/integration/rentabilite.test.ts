import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { chargerPortefeuille, chargerRentabiliteMandat, lire } from "@/lib/finances/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 3, étape 3.3 : rentabilité calculée en base (heures validées
 * seulement, tarif retenu, coût complet à la date, honoraires hors annulés),
 * et qui la lit : coût et marge pour la direction seule (L3-3).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-rentabilite" };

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

describe("rentabilité des mandats", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let mandatId: string;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["membre", "fiduciaire"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@rentabilite.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    // Coût complet : 100 pour le responsable (dès 2026), rien pour le membre.
    const fiche = await migrator.collaborateur.findUniqueOrThrow({
      where: { utilisateurId: u.resp!.id },
    });
    await migrator.coutHoraire.createMany({
      data: [
        {
          collaborateurId: fiche.id,
          valeur: "80",
          valableDu: new Date("2025-01-01T00:00:00Z"),
          valableAu: new Date("2025-12-31T00:00:00Z"),
          motif: "Coût 2025 (test)",
        },
        {
          collaborateurId: fiche.id,
          valeur: "100",
          valableDu: new Date("2026-01-01T00:00:00Z"),
          motif: "Coût 2026 (test)",
        },
      ],
    });
    const clientId = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000903", type: "societe", nom: "Garage Rentable SA" },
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
    const comptabilite = await prestation("comptabilite", "150.00");
    const conseil = await prestation("conseil", null);
    const mandat = await migrator.mandat.create({
      data: {
        clientId,
        entiteId: ref.entites.fiduciaire.id,
        modeFacturation: "temps_passe",
        membres: {
          create: [
            { utilisateurId: u.resp!.id, role: "responsable" },
            { utilisateurId: u.membre!.id, role: "collaborateur" },
          ],
        },
        prestations: { create: [{ prestationId: comptabilite }, { prestationId: conseil }] },
      },
    });
    mandatId = mandat.id;
    // Budget 2026 : 10 h et 1'500 CHF sur la comptabilité, au tarif de 140.
    await migrator.budgetMandat.create({
      data: {
        mandatId,
        annee: 2026,
        prestationId: comptabilite,
        minutes: 600,
        montant: "1500.00",
        tarifHoraire: "140.00",
      },
    });
    const heure = (
      utilisateurId: string,
      date: string,
      minutes: number,
      statut: "valide" | "soumis" | "brouillon",
      prestationId: string | null,
    ) => ({
      utilisateurId,
      date: new Date(`${date}T00:00:00Z`),
      minutes,
      entiteId: ref.entites.fiduciaire.id,
      clientId,
      mandatId,
      prestationId,
      facturable: true,
      statut,
    });
    await transactionPour(systeme, (tx) =>
      tx.saisieTemps.createMany({
        data: [
          // 6 h validées du responsable, en comptabilité : 6 × 140 ; coût 6 × 100.
          heure(u.resp!.id, "2026-03-02", 360, "valide", comptabilite),
          // 2 h validées du membre, en conseil (sans tarif, sans coût).
          heure(u.membre!.id, "2026-03-03", 120, "valide", conseil),
          // 3 h soumises, et 1 h en brouillon : hors calcul.
          heure(u.resp!.id, "2026-03-04", 180, "soumis", comptabilite),
          heure(u.resp!.id, "2026-03-05", 60, "brouillon", comptabilite),
          // 2025 : coût de 80, hors de l'année 2026.
          heure(u.resp!.id, "2025-11-03", 120, "valide", comptabilite),
        ],
      }),
    );
    await migrator.honoraire.createMany({
      data: [
        {
          mandatId,
          entiteId: ref.entites.fiduciaire.id,
          dateFacture: new Date("2026-04-30T00:00:00Z"),
          montant: "1000.00",
        },
        {
          mandatId,
          entiteId: ref.entites.fiduciaire.id,
          dateFacture: new Date("2026-05-31T00:00:00Z"),
          montant: "900.00",
          statut: "annule",
        },
      ],
    });
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("la direction voit les heures validées valorisées, le coût, la marge et l'état du budget", async () => {
    const r = await lire(u.direction!, (tx) => chargerRentabiliteMandat(tx, mandatId, 2026));
    expect(r).not.toBeNull();
    expect(r!.sommes).toEqual({
      minutesValidees: 480,
      minutesSoumises: 180,
      valeurTemps: 840,
      minutesSansTarif: 120,
      coutInterne: 600,
      minutesSansCout: 120,
      honoraires: 1000,
    });
    expect(r!.budget).toEqual({ minutes: 600, montant: 1500 });
    expect(r!.indicateurs).toMatchObject({
      consommationHeures: 0.8,
      marge: 400,
      margePourcent: 0.4,
      etat: "avertissement",
    });
    expect(r!.indicateurs.realisation).toBeCloseTo(1000 / 840);
    // L'année précédente : le coût de 2025.
    const avant = await lire(u.direction!, (tx) => chargerRentabiliteMandat(tx, mandatId, 2025));
    expect(avant!.sommes).toMatchObject({
      minutesValidees: 120,
      valeurTemps: 300,
      coutInterne: 160,
    });
    const portefeuille = await lire(u.direction!, (tx) =>
      chargerPortefeuille(tx, { annee: 2026, depassement: true }, 100),
    );
    expect(portefeuille.map((l) => l.mandat.id)).toEqual([mandatId]);
  });

  it("le responsable voit tout sauf le coût et la marge ; un membre ne voit rien", async () => {
    const r = await lire(u.resp!, (tx) => chargerRentabiliteMandat(tx, mandatId, 2026));
    expect(r!.sommes).toMatchObject({
      valeurTemps: 840,
      honoraires: 1000,
      coutInterne: null,
      minutesSansCout: null,
    });
    expect(r!.indicateurs.marge).toBeNull();
    expect(await lire(u.membre!, (tx) => chargerRentabiliteMandat(tx, mandatId, 2026))).toBeNull();
    // Même en appelant la fonction directement.
    const brut = await lire(
      u.membre!,
      (tx) =>
        tx.$queryRaw<
          unknown[]
        >`SELECT * FROM app_rentabilite_mandats(${[mandatId]}::text[], '2026-01-01'::date, '2026-12-31'::date)`,
    );
    expect(brut).toEqual([]);
  });

  it("module fermé : rien, même pour la direction", async () => {
    await migrator.module.update({ where: { code: "finances" }, data: { actif: false } });
    try {
      const direction = await connecte(u.direction!.id);
      expect(
        await lire(direction, (tx) => chargerRentabiliteMandat(tx, mandatId, 2026)),
      ).toBeNull();
      expect(await lire(u.resp!, (tx) => chargerRentabiliteMandat(tx, mandatId, 2026))).toBeNull();
    } finally {
      await migrator.module.update({ where: { code: "finances" }, data: { actif: true } });
    }
  });
});
