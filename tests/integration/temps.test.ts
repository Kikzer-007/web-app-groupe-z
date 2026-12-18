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
import {
  chargerAValider,
  chargerEtatMois,
  chargerHeuresMandat,
  chargerTempsExport,
  deciderSaisies,
  deverrouillerMois,
  verrouillerMois,
} from "@/lib/temps/validation";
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

  // ---------------------------------------------------------------------------
  // Étape 2.6 : validation et verrouillage du mois.

  const statutDe = (id: string) =>
    transactionPour(systeme, (tx) =>
      tx.saisieTemps.findUniqueOrThrow({
        where: { id },
        select: { statut: true, valideParId: true, motifRefus: true },
      }),
    );
  const idsDe = (where: object) =>
    transactionPour(systeme, async (tx) =>
      (await tx.saisieTemps.findMany({ where, select: { id: true } })).map((s) => s.id),
    );

  it("le responsable valide les heures de son mandat, pas les activités ni les siennes", async () => {
    expect((await enregistrerSemaine(u.gest!, { semaine, soumettre: true, cellules: [] })).ok).toBe(
      true,
    );
    const aValider = await lire(u.resp!, (tx) => chargerAValider(tx, u.resp!));
    expect(aValider).toHaveLength(1);
    expect(aValider[0]!.saisies.every((x) => x.mandat !== null)).toBe(true);

    const mandatIds = await idsDe({ utilisateurId: u.gest!.id, mandatId });
    expect(await deciderSaisies(u.resp!, { ids: mandatIds, decision: "valider" })).toEqual({
      ok: true,
      nombre: 2,
    });
    const v = await statutDe(mandatIds[0]!);
    expect(v).toMatchObject({ statut: "valide", valideParId: u.resp!.id });

    // L'activité interne n'est pas à lui ; l'auteur ne se valide pas.
    const activite = await idsDe({ utilisateurId: u.gest!.id, activiteId });
    expect((await deciderSaisies(u.resp!, { ids: activite, decision: "valider" })).ok).toBe(false);
    expect((await deciderSaisies(u.gest!, { ids: activite, decision: "valider" })).ok).toBe(false);
    await expect(
      transactionPour(u.gest!.contexte, (tx) =>
        tx.saisieTemps.update({ where: { id: activite[0]! }, data: { statut: "valide" } }),
      ),
    ).rejects.toThrow(/Changement de statut impossible/);
    // Un validateur ne touche pas au contenu.
    await expect(
      transactionPour(u.resp!.contexte, (tx) =>
        tx.saisieTemps.update({ where: { id: mandatIds[0]! }, data: { minutes: 15 } }),
      ),
    ).rejects.toThrow();

    // La direction refuse l'activité, avec un motif.
    expect(
      await deciderSaisies(u.direction!, {
        ids: activite,
        decision: "refuser",
        motif: "Préciser la formation",
      }),
    ).toEqual({ ok: true, nombre: 1 });
    expect(await statutDe(activite[0]!)).toMatchObject({
      statut: "refuse",
      motifRefus: "Préciser la formation",
    });
    // L'auteur corrige : la saisie redevient un brouillon.
    await enregistrerSemaine(u.gest!, {
      semaine,
      soumettre: false,
      cellules: [{ cle: ligneActivite, jour, valeur: "1,25" }],
    });
    expect(await statutDe(activite[0]!)).toMatchObject({ statut: "brouillon" });
  });

  it("les heures du mandat : l'équipe pour le responsable, les siennes pour un membre", async () => {
    const resp = await lire(u.resp!, (tx) => chargerHeuresMandat(tx, mandatId));
    expect(resp).toMatchObject({ totalMinutes: 255, valideesMinutes: 255 });
    expect(resp.parPersonne).toEqual([{ nom: "gest Test", minutes: 255, valideesMinutes: 255 }]);
    const autre = await lire(u.autre!, (tx) => chargerHeuresMandat(tx, mandatId));
    expect(autre.totalMinutes).toBe(0);
  });

  it("verrouille un mois fermé, sans heure en attente ; plus rien n'y bouge", async () => {
    const courant = cleJour(aujourdhui).slice(0, 7);
    expect(await verrouillerMois(u.direction!, courant)).toEqual({
      ok: false,
      erreur: "Ce mois est encore ouvert à la saisie (jusqu'au 5 du mois suivant).",
    });
    const ancien = new Date(
      Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth() - 2, 10),
    );
    const mois = cleJour(ancien).slice(0, 7);
    const vieille = await transactionPour(systeme, (tx) =>
      tx.saisieTemps.create({
        data: {
          utilisateurId: u.gest!.id,
          date: ancien,
          minutes: 120,
          entiteId: mandatEntite(),
          clientId,
          mandatId,
          statut: "soumis",
        },
      }),
    );
    expect(await verrouillerMois(u.resp!, mois)).toMatchObject({ ok: false });
    expect(await verrouillerMois(u.direction!, mois)).toEqual({
      ok: false,
      erreur: "Des heures de ce mois attendent encore leur validation.",
    });
    expect(
      (await deciderSaisies(u.direction!, { ids: [vieille.id], decision: "valider" })).ok,
    ).toBe(true);
    expect(await verrouillerMois(u.direction!, mois)).toEqual({ ok: true, nombre: 1 });
    await expect(
      transactionPour(u.direction!.contexte, (tx) =>
        tx.saisieTemps.update({ where: { id: vieille.id }, data: { statut: "soumis" } }),
      ),
    ).rejects.toThrow(/Ce mois est verrouillé/);
    const etat = await lire(u.direction!, (tx) => chargerEtatMois(tx, [mois]));
    expect(etat[0]).toMatchObject({ verrouille: { par: "direction Test" } });
    expect(etat[0]!.parStatut.valide).toBe(120);
    expect(await deverrouillerMois(u.direction!, mois)).toEqual({ ok: true, nombre: 1 });
  });

  it("l'export suit les filtres et la RLS", async () => {
    const tout = await lire(u.direction!, (tx) => chargerTempsExport(tx, {}, 5000));
    expect(tout.length).toBeGreaterThanOrEqual(4);
    const valides = await lire(u.direction!, (tx) =>
      chargerTempsExport(tx, { statut: "valide", du: jour }, 5000),
    );
    expect(valides.every((l) => l.statut === "valide")).toBe(true);
    expect(await lire(u.courtier!, (tx) => chargerTempsExport(tx, {}, 5000))).toHaveLength(0);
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
