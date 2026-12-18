import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cleJour, cleLigne, semaineDecalee, semaineIso } from "@/lib/temps/regles";
import {
  chargerSemaine,
  enregistrerSemaine,
  lire,
  retirerSoumission,
  saisirTempsTache,
} from "@/lib/temps/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 2, étape 2.5 : saisie du temps, vérifiée en base (jours ouverts,
 * 24 heures, statuts, visibilité L2-8, refus sans permission).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-temps" };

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

const aujourdhui = aujourdhuiUtc();
const jour = cleJour(aujourdhui);
const semaine = semaineIso(aujourdhui);

describe("saisie du temps", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let clientId: string;
  let mandatId: string;
  let tacheId: string;
  let activiteId: string;
  let ligneMandat: string;
  let ligneActivite: string;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["gest", "fiduciaire"],
      ["autre", "fiduciaire"],
      ["courtier", "courtier"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@temps.test`,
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
        data: { numeroGroupe: "Z-000801", type: "societe", nom: "Horlogerie Fictive SA" },
      })
    ).id;
    mandatId = (
      await migrator.mandat.create({
        data: {
          clientId,
          entiteId: ref.entites.fiduciaire.id,
          membres: {
            create: [
              { utilisateurId: u.resp!.id, role: "responsable" },
              { utilisateurId: u.gest!.id, role: "gestionnaire" },
            ],
          },
        },
      })
    ).id;
    tacheId = (
      await migrator.tache.create({
        data: {
          titre: "Saisir les écritures",
          clientId,
          mandatId,
          entiteId: ref.entites.fiduciaire.id,
          responsableId: u.gest!.id,
          creeParId: u.gest!.id,
        },
      })
    ).id;
    activiteId = (
      await migrator.activiteInterne.findUniqueOrThrow({ where: { code: "formation" } })
    ).id;
    ligneMandat = cleLigne({
      clientId,
      mandatId,
      tacheId: null,
      prestationId: null,
      activiteId: null,
      facturable: true,
    });
    ligneActivite = cleLigne({
      clientId: null,
      mandatId: null,
      tacheId: null,
      prestationId: null,
      activiteId,
      facturable: false,
    });
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("enregistre la grille, refuse plus de 24 heures par jour", async () => {
    const r = await enregistrerSemaine(u.gest!, {
      semaine,
      soumettre: false,
      cellules: [
        { cle: ligneMandat, jour, valeur: "2,5" },
        { cle: ligneActivite, jour, valeur: "1" },
      ],
    });
    expect(r.ok).toBe(true);
    const lignes = await lire(u.gest!, (tx) => chargerSemaine(tx, u.gest!.id, semaine));
    expect(lignes.map((l) => [l.libelle, l.cellules.get(jour)?.minutes])).toEqual(
      expect.arrayContaining([
        ["Horlogerie Fictive SA (Z-000801)", 150],
        ["Formation", 60],
      ]),
    );

    const trop = await enregistrerSemaine(u.gest!, {
      semaine,
      soumettre: false,
      cellules: [{ cle: ligneMandat, jour, valeur: "23,5" }],
    });
    expect(trop).toEqual({ ok: false, erreur: "Plus de 24 heures saisies sur une journée." });

    const invalide = await enregistrerSemaine(u.gest!, {
      semaine,
      soumettre: false,
      cellules: [{ cle: ligneMandat, jour, valeur: "1,1" }],
    });
    expect(invalide.ok).toBe(false);
  });

  it("refuse un jour hors de la fenêtre et un mois fermé", async () => {
    const prochaine = semaineDecalee(semaine, 1);
    const lundiProchain = cleJour(
      new Date(aujourdhui.getTime() + (8 - (aujourdhui.getUTCDay() || 7)) * 86_400_000),
    );
    const futur = await enregistrerSemaine(u.gest!, {
      semaine: prochaine,
      soumettre: false,
      cellules: [{ cle: ligneActivite, jour: lundiProchain, valeur: "1" }],
    });
    expect(futur.ok).toBe(false);
    const vieux = new Date(Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth() - 2, 10));
    await expect(
      transactionPour(u.gest!.contexte, (tx) =>
        tx.saisieTemps.create({
          data: {
            utilisateurId: u.gest!.id,
            date: vieux,
            minutes: 60,
            entiteId: mandatEntite(),
            activiteId,
          },
        }),
      ),
    ).rejects.toThrow(/pas ouvert à la saisie/);
  });

  it("soumet la semaine ; une saisie soumise ne se modifie plus, sauf retrait", async () => {
    const r = await enregistrerSemaine(u.gest!, { semaine, soumettre: true, cellules: [] });
    expect(r).toMatchObject({ ok: true, soumises: 2 });
    const soumise = await transactionPour(systeme, (tx) =>
      tx.saisieTemps.findFirstOrThrow({ where: { utilisateurId: u.gest!.id, mandatId } }),
    );
    expect(soumise.statut).toBe("soumis");
    await expect(
      transactionPour(u.gest!.contexte, (tx) =>
        tx.saisieTemps.update({ where: { id: soumise.id }, data: { minutes: 30 } }),
      ),
    ).rejects.toThrow(/ne se modifie plus/);
    // L'auteur ne valide pas lui-même (validation : étape 2.6).
    await expect(
      transactionPour(u.gest!.contexte, (tx) =>
        tx.saisieTemps.update({ where: { id: soumise.id }, data: { statut: "valide" } }),
      ),
    ).rejects.toThrow(/Changement de statut impossible/);
    // La grille laisse la cellule soumise telle quelle.
    await enregistrerSemaine(u.gest!, {
      semaine,
      soumettre: false,
      cellules: [{ cle: ligneMandat, jour, valeur: "8" }],
    });
    expect(
      (
        await transactionPour(systeme, (tx) =>
          tx.saisieTemps.findUniqueOrThrow({ where: { id: soumise.id } }),
        )
      ).minutes,
    ).toBe(150);

    expect((await retirerSoumission(u.gest!, semaine)).ok).toBe(true);
    await enregistrerSemaine(u.gest!, {
      semaine,
      soumettre: false,
      cellules: [{ cle: ligneMandat, jour, valeur: "3" }],
    });
    expect(
      await transactionPour(systeme, (tx) =>
        tx.saisieTemps.findUniqueOrThrow({ where: { id: soumise.id } }),
      ),
    ).toMatchObject({ minutes: 180, statut: "brouillon", soumisLe: null });
  });

  it("saisit depuis une tâche, en cumulant la journée", async () => {
    for (const duree of [45, 30]) {
      const r = await saisirTempsTache(u.gest!, {
        tacheId,
        date: jour,
        duree,
        facturable: true,
        commentaire: "Écritures",
      });
      expect(r.ok).toBe(true);
    }
    const s = await transactionPour(systeme, (tx) =>
      tx.saisieTemps.findFirstOrThrow({ where: { tacheId } }),
    );
    expect(s).toMatchObject({
      minutes: 75,
      clientId,
      mandatId,
      commentaire: "Écritures / Écritures",
    });
  });

  it("chacun ses heures ; le responsable du mandat et la direction voient l'équipe (L2-8)", async () => {
    const vues = async (qui: UtilisateurConnecte) =>
      transactionPour(qui.contexte, (tx) =>
        tx.saisieTemps.findMany({ where: { utilisateurId: u.gest!.id } }),
      );
    expect(await vues(u.gest!)).toHaveLength(3);
    // Responsable : les heures du mandat, pas l'activité interne.
    expect((await vues(u.resp!)).every((s) => s.mandatId === mandatId)).toBe(true);
    expect(await vues(u.resp!)).toHaveLength(2);
    expect(await vues(u.direction!)).toHaveLength(3);
    expect(await vues(u.autre!)).toHaveLength(0);
    expect(await vues(u.courtier!)).toHaveLength(0);
  });

  it("refuse la saisie sans la permission et pour quelqu'un d'autre", async () => {
    await expect(
      transactionPour(u.courtier!.contexte, (tx) =>
        tx.saisieTemps.create({
          data: {
            utilisateurId: u.courtier!.id,
            date: aujourdhui,
            minutes: 60,
            entiteId: mandatEntite(),
            activiteId,
          },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      transactionPour(u.resp!.contexte, (tx) =>
        tx.saisieTemps.create({
          data: {
            utilisateurId: u.gest!.id,
            date: aujourdhui,
            minutes: 60,
            entiteId: mandatEntite(),
            activiteId,
          },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  // Entité fiduciaire, lue une fois (les saisies d'activité en ont besoin).
  let entiteFiduciaire = "";
  function mandatEntite() {
    return entiteFiduciaire;
  }
  beforeAll(async () => {
    entiteFiduciaire = (await migrator.entite.findUniqueOrThrow({ where: { code: "fiduciaire" } }))
      .id;
  });
});
