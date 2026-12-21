import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { proposerAffectation } from "@/lib/affectation/service";
import { chargerCapacite } from "@/lib/capacite/service";
import { sommer } from "@/lib/capacite/regles";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 4, étape 4.3 : aide à l'affectation. Classement (équipe, niveau,
 * heures libres) et disponibilité calculée en base, sans détail.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-affectation" };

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
// Lundi 2 mars 2026 : les 4 semaines vont jusqu'au 29 mars.
const AUJOURDHUI = d("2026-03-04");

describe("aide à l'affectation", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let prestationId: string;
  let equipeId: string;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    const entiteId = ref.entites.fiduciaire.id;
    for (const cle of ["resp", "equipier", "expert", "debutant", "novice", "absent"] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@affectation.test`,
          nom: cle,
          prenom: "Test",
          actif: true,
          roles: { create: { roleId: ref.roles.fiduciaire!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    equipeId = (
      await migrator.equipe.create({
        data: { entiteId, libelle: "Tenue (test)", responsableId: u.resp!.id },
      })
    ).id;
    prestationId = (
      await migrator.prestation.create({
        data: { code: "tenue_test", libelle: "Tenue comptable (test)", entiteId },
      })
    ).id;
    const niveaux = new Map(
      (await migrator.niveauCompetence.findMany()).map((n) => [n.rang, n.id]),
    );
    const fiches = new Map(
      (await migrator.collaborateur.findMany({ select: { id: true, utilisateurId: true } })).map(
        (c) => [c.utilisateurId, c.id],
      ),
    );
    const contrat = (cle: string) => ({
      collaborateurId: fiches.get(u[cle]!.id)!,
      dateEntree: d("2025-01-01"),
      tauxActivite: 100,
      heuresHebdo: "40",
    });
    await migrator.collaborateurContrat.createMany({
      data: ["equipier", "expert", "debutant", "absent"].map(contrat),
    });
    await migrator.collaborateur.update({
      where: { utilisateurId: u.equipier!.id },
      data: { equipeId },
    });
    await migrator.competence.createMany({
      data: [
        ["equipier", 2],
        ["expert", 4],
        ["debutant", 2],
        ["novice", 0],
        ["absent", 4],
      ].map(([cle, rang]) => ({
        collaborateurId: fiches.get(u[cle as string]!.id)!,
        prestationId,
        niveauId: niveaux.get(rang as number)!,
      })),
    });
    // Le débutant a 100 h de tâches prévues ; l'absent est absent tout le mois.
    await migrator.tache.create({
      data: {
        titre: "Bouclement (test)",
        responsableId: u.debutant!.id,
        creeParId: u.debutant!.id,
        echeance: d("2026-03-12"),
        dureePrevueMinutes: 6000,
      },
    });
    await migrator.absence.create({
      data: {
        collaborateurId: fiches.get(u.absent!.id)!,
        du: d("2026-03-01"),
        au: d("2026-03-31"),
        type: "vacances",
      },
    });
  });

  afterAll(async () => {
    await migrator.module.update({ where: { code: "cockpit" }, data: { actif: true } });
    await viderTables();
    await fermer();
  });

  it("l'équipe d'abord, puis le niveau, puis les heures libres ; jamais « ne maîtrise pas »", async () => {
    const liste = await lire(u.resp!, (tx) =>
      proposerAffectation(tx, { prestationIds: [prestationId], equipeId, aujourdhui: AUJOURDHUI }),
    );
    expect(liste.map((c) => c.nom)).toEqual(["equipier", "expert", "absent", "debutant"]);
    const parNom = new Map(liste.map((c) => [c.nom, c]));
    // 4 semaines × 40 h = 160 h ; le débutant a 100 h prévues ; l'absent n'a aucune capacité.
    expect(parNom.get("expert")).toMatchObject({ libreMinutes: 9600, avecCapacite: true });
    expect(parNom.get("debutant")?.libreMinutes).toBe(3600);
    expect(parNom.get("absent")).toMatchObject({ libreMinutes: 0, avecCapacite: false });
    expect(parNom.get("equipier")?.memeEquipe).toBe(true);
    expect(parNom.get("expert")?.niveau?.libelle).toBe("Peut contrôler");
  });

  it("les choix possibles et les exclusions sont respectés", async () => {
    const liste = await lire(u.resp!, (tx) =>
      proposerAffectation(tx, {
        prestationIds: [prestationId],
        equipeId,
        parmi: [u.expert!.id, u.debutant!.id, u.equipier!.id],
        exclure: [u.equipier!.id],
        aujourdhui: AUJOURDHUI,
        limite: 1,
      }),
    );
    expect(liste.map((c) => c.nom)).toEqual(["expert"]);
  });

  it("même calcul que la capacité : heures libres = capacité − charge prévue", async () => {
    const semaines = await transactionPour(systeme, (tx) =>
      chargerCapacite(tx, [u.debutant!.id], d("2026-03-02"), d("2026-03-29")),
    );
    const s = sommer(semaines);
    const [dispo] = await transactionPour(
      systeme,
      (tx) =>
        tx.$queryRaw<{ libre_minutes: bigint }[]>`
        SELECT libre_minutes FROM app_disponibilite(${[u.debutant!.id]}::text[],
          '2026-03-02'::date, '2026-03-29'::date)`,
    );
    expect(Number(dispo!.libre_minutes)).toBe(Math.round((s.capacite - s.prevues) / 60) * 60);
  });

  it("module fermé : le classement reste, sans disponibilité ; le calcul brut est fermé", async () => {
    await migrator.module.update({ where: { code: "cockpit" }, data: { actif: false } });
    try {
      const resp = await connecte(u.resp!.id);
      const liste = await lire(resp, (tx) =>
        proposerAffectation(tx, {
          prestationIds: [prestationId],
          equipeId,
          aujourdhui: AUJOURDHUI,
        }),
      );
      // Sans disponibilité, deux personnes de même niveau se suivent par nom.
      expect(liste.map((c) => c.nom)).toEqual(["equipier", "absent", "expert", "debutant"]);
      expect(liste.every((c) => c.libreMinutes === null)).toBe(true);
    } finally {
      await migrator.module.update({ where: { code: "cockpit" }, data: { actif: true } });
    }
    await expect(
      lire(
        u.resp!,
        (tx) =>
          tx.$queryRaw`SELECT * FROM app_capacite_calcul(${[u.expert!.id]}::text[],
          '2026-03-02'::date, '2026-03-08'::date)`,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
