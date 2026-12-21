import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import {
  changerControleRequis,
  chargerControleTache,
  demanderControle,
  enregistrerControle,
} from "@/lib/qualite/service";
import { changerStatutTache } from "@/lib/taches/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 5, étape 5.0 : contrôle à quatre yeux (L5-1, L5-2). Les règles sont
 * en base : qui contrôle, quand une tâche « contrôle requis » se termine.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-qualite" };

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

describe("qualité : contrôle à quatre yeux", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let entiteId: string;
  let clientId: string;
  let mandatId: string;
  let checklistId: string;
  let obligatoire: string;
  let facultatif: string;
  let tacheId: string;

  const peutControler = async (qui: UtilisateurConnecte, id = tacheId) => {
    const [r] = await lire(
      qui,
      (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT app_peut_controler(${id}) AS ok`,
    );
    return r!.ok;
  };
  const nouvelleTache = async (titre: string) =>
    (
      await migrator.tache.create({
        data: {
          titre,
          clientId,
          entiteId,
          mandatId,
          responsableId: u.auteur!.id,
          creeParId: u.auteur!.id,
          statut: "en_cours",
          controleRequis: true,
          checklistId,
        },
      })
    ).id;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    entiteId = ref.entites.fiduciaire.id;
    const roles = {
      direction: ref.roles.direction!.id,
      resp: ref.roles.fiduciaire!.id,
      auteur: ref.roles.fiduciaire!.id,
      controleur: ref.roles.fiduciaire!.id,
      expert: ref.roles.fiduciaire!.id,
      collegue: ref.roles.fiduciaire!.id,
    };
    for (const [cle, roleId] of Object.entries(roles)) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@qualite.test`,
          nom: cle,
          prenom: "Test",
          actif: true,
          roles: { create: { roleId } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    const prestationId = (
      await migrator.prestation.create({
        data: { code: "bouclement_test", libelle: "Bouclement (test)", entiteId },
      })
    ).id;
    clientId = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000951", type: "societe", nom: "Atelier Fictif SA" },
      })
    ).id;
    mandatId = (
      await migrator.mandat.create({
        data: {
          clientId,
          entiteId,
          modeFacturation: "forfait",
          tvaAssujetti: false,
          logicielTenue: "Logiciel fictif",
          assurances: "externe",
        },
      })
    ).id;
    await migrator.mandatPrestation.create({
      data: { mandatId, prestationId, realisePar: "nous" },
    });
    await migrator.mandatMembre.createMany({
      data: [
        { mandatId, utilisateurId: u.resp!.id, role: "responsable" as const },
        { mandatId, utilisateurId: u.auteur!.id, role: "gestionnaire" as const },
        { mandatId, utilisateurId: u.controleur!.id, role: "controleur" as const },
        { mandatId, utilisateurId: u.collegue!.id, role: "collaborateur" as const },
      ],
    });
    await migrator.mandat.update({
      where: { id: mandatId },
      data: { statut: "actif", debut: d("2026-01-01") },
    });
    const expert = await migrator.collaborateur.findUniqueOrThrow({
      where: { utilisateurId: u.expert!.id },
    });
    const rang4 = await migrator.niveauCompetence.findFirstOrThrow({ where: { rang: 4 } });
    await migrator.competence.create({
      data: { collaborateurId: expert.id, prestationId, niveauId: rang4.id },
    });
    const liste = await migrator.checklistModele.create({
      data: {
        libelle: "Bouclement (test)",
        prestationId,
        points: {
          create: [
            { ordre: 1, libelle: "Banques concordantes", obligatoire: true },
            { ordre: 2, libelle: "Annexe complète", obligatoire: false },
          ],
        },
      },
      include: { points: { orderBy: { ordre: "asc" } } },
    });
    checklistId = liste.id;
    obligatoire = liste.points[0]!.id;
    facultatif = liste.points[1]!.id;
    tacheId = await nouvelleTache("Comptes annuels (test)");
  });

  afterAll(async () => {
    await migrator.module.update({ where: { code: "qualite" }, data: { actif: true } });
    await viderTables();
    await fermer();
  });

  it("qui contrôle : contrôleur, responsable du mandat, niveau « Peut contrôler », direction ; jamais l'auteur", async () => {
    expect(await peutControler(u.controleur!)).toBe(true);
    expect(await peutControler(u.resp!)).toBe(true);
    expect(await peutControler(u.expert!)).toBe(true);
    expect(await peutControler(u.direction!)).toBe(true);
    expect(await peutControler(u.auteur!)).toBe(false);
    expect(await peutControler(u.collegue!)).toBe(false);
    // Qui a saisi des heures sur la tâche ne la contrôle pas (travail réassigné ensuite).
    await migrator.saisieTemps.create({
      data: {
        utilisateurId: u.expert!.id,
        date: d(new Date().toISOString().slice(0, 10)),
        minutes: 60,
        entiteId,
        clientId,
        mandatId,
        tacheId,
      },
    });
    expect(await peutControler(u.expert!)).toBe(false);
  });

  it("ne se termine pas sans contrôle validé ; l'auteur ne se contrôle pas lui-même", async () => {
    expect(await changerStatutTache(u.auteur!, { tacheId, statut: "terminee" })).toEqual({
      ok: false,
      erreur: "Cette tâche demande un contrôle validé avant d'être terminée.",
    });
    expect(
      await enregistrerControle(u.auteur!, {
        tacheId,
        resultat: "valide",
        reponses: { [obligatoire]: "conforme", [facultatif]: "conforme" },
      }),
    ).toEqual({
      ok: false,
      erreur: "Contrôle à quatre yeux : le responsable de la tâche ne la contrôle pas lui-même.",
    });
    expect(
      await enregistrerControle(u.collegue!, {
        tacheId,
        resultat: "valide",
        reponses: { [obligatoire]: "conforme", [facultatif]: "conforme" },
      }),
    ).toEqual({ ok: false, erreur: "Vous ne pouvez pas contrôler cette tâche." });
  });

  it("à corriger, puis validé : chaque point répondu, un point obligatoire non conforme bloque", async () => {
    expect((await demanderControle(u.auteur!, tacheId)).ok).toBe(true);
    expect(
      await enregistrerControle(u.controleur!, {
        tacheId,
        resultat: "valide",
        reponses: { [obligatoire]: "conforme" },
      }),
    ).toEqual({ ok: false, erreur: "Répondez à chaque point de la liste de contrôle." });
    expect(
      await enregistrerControle(u.controleur!, {
        tacheId,
        resultat: "valide",
        reponses: { [obligatoire]: "non_conforme", [facultatif]: "conforme" },
      }),
    ).toEqual({
      ok: false,
      erreur: "Un point obligatoire n'est pas conforme : le contrôle ne peut pas être validé.",
    });
    expect(
      (
        await enregistrerControle(u.controleur!, {
          tacheId,
          resultat: "a_corriger",
          commentaire: "Relevé de décembre manquant (test).",
          reponses: { [obligatoire]: "non_conforme", [facultatif]: "sans_objet" },
        })
      ).ok,
    ).toBe(true);
    const apres = await migrator.tache.findUniqueOrThrow({ where: { id: tacheId } });
    expect(apres).toMatchObject({ statut: "en_cours", controleDemandeLe: null });
    expect((await changerStatutTache(u.auteur!, { tacheId, statut: "terminee" })).ok).toBe(false);

    // Un point facultatif non conforme n'empêche pas de valider.
    expect(
      (
        await enregistrerControle(u.controleur!, {
          tacheId,
          resultat: "valide",
          reponses: { [obligatoire]: "conforme", [facultatif]: "non_conforme" },
        })
      ).ok,
    ).toBe(true);
    expect((await changerStatutTache(u.auteur!, { tacheId, statut: "terminee" })).ok).toBe(true);

    // L'auteur lit l'historique ; les points sont copiés, la liste peut changer ensuite.
    await migrator.checklistPoint.update({
      where: { id: facultatif },
      data: { libelle: "Annexe complète et signée" },
    });
    const controles = await lire(u.auteur!, (tx) =>
      tx.controle.findMany({
        where: { tacheId },
        orderBy: { createdAt: "asc" },
        include: { points: { orderBy: { ordre: "asc" } } },
      }),
    );
    expect(controles.map((c) => c.resultat)).toEqual(["a_corriger", "valide"]);
    expect(controles[0]!.controleurId).toBe(u.controleur!.id);
    expect(controles[1]!.points.map((p) => p.libelle)).toEqual([
      "Banques concordantes",
      "Annexe complète",
    ]);
  });

  it("« contrôle requis » : le responsable du mandat ou la direction le change, pas l'auteur", async () => {
    const id = await nouvelleTache("Décompte (test)");
    expect(await changerControleRequis(u.auteur!, { tacheId: id, controleRequis: false })).toEqual({
      ok: false,
      erreur:
        "Seul le responsable du mandat, s'il ne fait pas la tâche, ou la direction change le contrôle requis.",
    });
    expect((await changerControleRequis(u.resp!, { tacheId: id, controleRequis: false })).ok).toBe(
      true,
    );
    expect((await changerStatutTache(u.auteur!, { tacheId: id, statut: "terminee" })).ok).toBe(
      true,
    );
    const etat = await lire(u.auteur!, async (tx) =>
      chargerControleTache(tx, await tx.tache.findUniqueOrThrow({ where: { id } })),
    );
    expect(etat).toBeNull();
  });

  it("écriture directe refusée ; une étape transmet le contrôle à sa tâche", async () => {
    await expect(
      lire(u.direction!, (tx) =>
        tx.controle.create({
          data: { tacheId, controleurId: u.direction!.id, resultat: "valide" },
        }),
      ),
    ).rejects.toThrow(/row-level security|permission denied/);
    const modele = await migrator.modeleProcessus.create({
      data: { entiteId, libelle: "Modèle (test)", recurrence: "annuelle" },
    });
    const etape = await migrator.modeleEtape.create({
      data: {
        modeleId: modele.id,
        ordre: 1,
        titre: "Établir (test)",
        controleRequis: true,
        checklistId,
      },
    });
    const tache = await migrator.tache.create({
      data: {
        titre: "Générée (test)",
        responsableId: u.auteur!.id,
        creeParId: u.auteur!.id,
        etapeId: etape.id,
      },
    });
    expect(tache).toMatchObject({ controleRequis: true, checklistId });
  });

  it("module Qualité fermé : contrôles illisibles, plus de blocage", async () => {
    const id = await nouvelleTache("Module fermé (test)");
    await migrator.module.update({ where: { code: "qualite" }, data: { actif: false } });
    try {
      const direction = await connecte(u.direction!.id);
      const auteur = await connecte(u.auteur!.id);
      expect(await lire(direction, (tx) => tx.controle.count())).toBe(0);
      expect(await peutControler(direction, id)).toBe(false);
      expect((await changerStatutTache(auteur, { tacheId: id, statut: "terminee" })).ok).toBe(true);
    } finally {
      await migrator.module.update({ where: { code: "qualite" }, data: { actif: true } });
    }
    expect(await lire(u.direction!, (tx) => tx.controle.count())).toBe(2);
  });
});
