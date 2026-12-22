import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import {
  changerControleRequis,
  chargerControleTache,
  chargerCorrection,
  chargerTableauQualite,
  demanderControle,
  enregistrerCause,
  enregistrerControle,
  traiterAnomalie,
} from "@/lib/qualite/service";
import { proposerControleurs } from "@/lib/affectation/service";
import { lireFiltresQualite } from "@/lib/qualite/regles";
import { changerStatutTache, chargerMesTaches } from "@/lib/taches/service";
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
  const causes: Record<"piece" | "saisie", string> = { piece: "", saisie: "" };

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
    const toutes = await migrator.causeAnomalie.findMany();
    const id = (libelle: string) => toutes.find((c) => c.libelle === libelle)!.id;
    causes.piece = id("Pièce manquante");
    causes.saisie = id("Erreur de saisie");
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

  it("à corriger, puis validé : chaque point répondu, une cause par point non conforme, une tâche de correction", async () => {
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
      await enregistrerControle(u.controleur!, {
        tacheId,
        resultat: "a_corriger",
        commentaire: "Relevé de décembre manquant (test).",
        reponses: { [obligatoire]: "non_conforme", [facultatif]: "sans_objet" },
      }),
    ).toEqual({ ok: false, erreur: "Indiquez la cause de chaque point non conforme." });
    expect(
      (
        await enregistrerControle(u.controleur!, {
          tacheId,
          resultat: "a_corriger",
          commentaire: "Relevé de décembre manquant (test).",
          reponses: { [obligatoire]: "non_conforme", [facultatif]: "sans_objet" },
          anomalies: {
            [obligatoire]: { cause: causes.piece, description: "Relevé de décembre (test)" },
            libre: { cause: causes.saisie },
          },
        })
      ).ok,
    ).toBe(true);
    const apres = await migrator.tache.findUniqueOrThrow({ where: { id: tacheId } });
    // Anomalies : la gravité par défaut suit le point (obligatoire : majeure), la libre est mineure.
    const premieres = await lire(u.auteur!, (tx) =>
      tx.anomalie.findMany({
        where: { controle: { tacheId } },
        orderBy: { gravite: "asc" },
        include: { controlePoint: true },
      }),
    );
    expect(premieres.map((a) => [a.gravite, a.statut, a.controlePoint?.libelle ?? null])).toEqual([
      ["mineure", "ouverte", null],
      ["majeure", "ouverte", "Banques concordantes"],
    ]);
    // Tâche de correction pour l'auteur (L5-3), avec les anomalies dans sa description.
    const correction = await lire(u.auteur!, (tx) =>
      tx.controle.findFirstOrThrow({
        where: { tacheId, resultat: "a_corriger" },
        select: { tacheCorrection: true },
      }),
    );
    expect(correction.tacheCorrection).toMatchObject({
      titre: "Corriger : Comptes annuels (test)",
      responsableId: u.auteur!.id,
      creeParId: u.controleur!.id,
      mandatId,
      priorite: "haute",
      statut: "a_faire",
    });
    expect(correction.tacheCorrection!.description).toContain(
      "- Pièce manquante (majeure) : Banques concordantes — Relevé de décembre (test)",
    );
    expect(apres).toMatchObject({ statut: "en_cours", controleDemandeLe: null });
    expect((await changerStatutTache(u.auteur!, { tacheId, statut: "terminee" })).ok).toBe(false);

    // Un point facultatif non conforme n'empêche pas de valider.
    expect(
      await enregistrerControle(u.controleur!, {
        tacheId,
        resultat: "valide",
        reponses: { [obligatoire]: "conforme", [facultatif]: "non_conforme" },
        anomalies: { [facultatif]: { cause: causes.saisie, gravite: "majeure" } },
      }),
    ).toEqual({ ok: false, erreur: "Une anomalie majeure demande « À corriger »." });
    expect(
      (
        await enregistrerControle(u.controleur!, {
          tacheId,
          resultat: "valide",
          reponses: { [obligatoire]: "conforme", [facultatif]: "non_conforme" },
          anomalies: { [facultatif]: { cause: causes.saisie } },
        })
      ).ok,
    ).toBe(true);
    // Le contrôle validé accepte sa propre anomalie et clôt les ouvertes des précédents.
    const statuts = await migrator.anomalie.findMany({
      where: { controle: { tacheId } },
      orderBy: { createdAt: "asc" },
      select: { statut: true, traiteeParId: true },
    });
    expect(statuts.map((a) => a.statut).sort()).toEqual(["acceptee", "corrigee", "corrigee"]);
    expect(new Set(statuts.map((a) => a.traiteeParId))).toEqual(new Set([u.controleur!.id]));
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

  it("la tâche de correction terminée corrige ses anomalies ; le traitement à la main est réservé", async () => {
    const id = await nouvelleTache("Salaires (test)");
    expect(
      (
        await enregistrerControle(u.resp!, {
          tacheId: id,
          resultat: "a_corriger",
          reponses: { [obligatoire]: "non_conforme", [facultatif]: "non_conforme" },
          anomalies: {
            [obligatoire]: { cause: causes.piece },
            [facultatif]: { cause: causes.saisie },
          },
        })
      ).ok,
    ).toBe(true);
    const controle = await migrator.controle.findFirstOrThrow({
      where: { tacheId: id },
      include: { anomalies: { orderBy: { gravite: "asc" } } },
    });
    const [mineure, majeure] = controle.anomalies;

    // Traiter à la main : ni l'auteur ni un collègue ; le contrôleur qui l'a relevée, oui.
    for (const qui of [u.auteur!, u.collegue!]) {
      expect(await traiterAnomalie(qui, { anomalieId: mineure!.id, statut: "acceptee" })).toEqual({
        ok: false,
        erreur: "Vous ne pouvez pas traiter cette anomalie.",
      });
    }
    expect(
      (await traiterAnomalie(u.resp!, { anomalieId: mineure!.id, statut: "acceptee" })).ok,
    ).toBe(true);
    expect(
      await traiterAnomalie(u.direction!, { anomalieId: mineure!.id, statut: "corrigee" }),
    ).toEqual({ ok: false, erreur: "Cette anomalie est déjà traitée." });
    // Écriture directe refusée.
    await expect(
      lire(u.direction!, (tx) =>
        tx.anomalie.update({ where: { id: majeure!.id }, data: { statut: "corrigee" } }),
      ),
    ).rejects.toThrow();

    // L'auteur termine la tâche de correction : l'anomalie restante est corrigée.
    expect(
      (
        await changerStatutTache(u.auteur!, {
          tacheId: controle.tacheCorrectionId!,
          statut: "terminee",
        })
      ).ok,
    ).toBe(true);
    expect(await migrator.anomalie.findUniqueOrThrow({ where: { id: majeure!.id } })).toMatchObject(
      { statut: "corrigee", traiteeParId: u.auteur!.id },
    );

    // La correction lue depuis sa tâche (encart Correction).
    const lue = await lire(u.auteur!, (tx) => chargerCorrection(tx, controle.tacheCorrectionId!));
    expect(lue?.tache?.id).toBe(id);
    expect(lue?.anomalies.map((a) => a.statut).sort()).toEqual(["acceptee", "corrigee"]);
  });

  it("page Qualité : en attente, anomalies par cause et par mois ; causes tenues par la direction", async () => {
    const id = await nouvelleTache("En attente (test)");
    expect((await demanderControle(u.auteur!, id)).ok).toBe(true);
    const filtres = lireFiltresQualite({ type: "annee" }, new Date());
    const t = await lire(u.direction!, (tx) => chargerTableauQualite(tx, filtres));
    expect(t.enAttente.map((a) => a.titre)).toContain("En attente (test)");
    expect(t.mois).toHaveLength(12);
    const parCause = Object.fromEntries(t.parCause.map((l) => [l.cause, l.total]));
    expect(parCause).toEqual({ "Pièce manquante": 2, "Erreur de saisie": 3 });
    expect(t.controleurs.map((c) => c.id).sort()).toEqual([u.controleur!.id, u.resp!.id].sort());
    // Filtre contrôleur : rien d'autre.
    const seul = await lire(u.direction!, (tx) =>
      chargerTableauQualite(tx, { ...filtres, controleur: u.resp!.id }),
    );
    expect(seul.controles.every((c) => c.controleur.nom === "resp")).toBe(true);

    // Causes : la direction en ajoute ; un collaborateur non.
    expect(
      (await enregistrerCause(u.direction!, { libelle: "Cause (test)", ordre: 50, actif: true }))
        .ok,
    ).toBe(true);
    expect(
      await enregistrerCause(u.direction!, { libelle: "Cause (test)", ordre: 51, actif: true }),
    ).toEqual({ ok: false, erreur: "Une cause porte déjà ce libellé." });
    expect(
      (await enregistrerCause(u.auteur!, { libelle: "Autre (test)", ordre: 52, actif: true })).ok,
    ).toBe(false);
    await migrator.causeAnomalie.deleteMany({ where: { libelle: "Cause (test)" } });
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

  it("un contrôle validé clôt la demande ; le travail repris demande un nouveau contrôle", async () => {
    const id = await nouvelleTache("Reprise (test)");
    const reponses = { [obligatoire]: "conforme", [facultatif]: "conforme" } as const;
    const valider = () =>
      enregistrerControle(u.controleur!, { tacheId: id, resultat: "valide", reponses });
    const etat = async () => {
      const tache = await migrator.tache.findUniqueOrThrow({ where: { id } });
      const c = await lire(u.auteur!, (tx) => chargerControleTache(tx, tache));
      return { etat: c!.etat, perime: c!.perime };
    };
    const enAttente = async () =>
      (
        await lire(u.direction!, (tx) =>
          chargerTableauQualite(tx, lireFiltresQualite({}, new Date())),
        )
      ).enAttente.some((t) => t.id === id);
    const terminer = () => changerStatutTache(u.auteur!, { tacheId: id, statut: "terminee" });
    const refus = {
      ok: false,
      erreur: "Cette tâche demande un contrôle validé avant d'être terminée.",
    };

    // Listes de tâches : pas de « Terminer » tant qu'un contrôle est attendu.
    const attendu = async () => {
      const auteur = await connecte(u.auteur!.id);
      const mes = await chargerMesTaches(dbPour(auteur.contexte), auteur.id);
      return mes.miennes.find((t) => t.id === id)?.controleAttendu;
    };

    expect((await demanderControle(u.auteur!, id)).ok).toBe(true);
    expect(await enAttente()).toBe(true);
    expect(await attendu()).toBe(true);
    await migrator.module.update({ where: { code: "qualite" }, data: { actif: false } });
    expect(await attendu()).toBe(false);
    await migrator.module.update({ where: { code: "qualite" }, data: { actif: true } });
    expect((await valider()).ok).toBe(true);
    expect(await attendu()).toBe(false);
    // Validée mais pas encore terminée : plus en attente d'un contrôle.
    expect(await enAttente()).toBe(false);
    expect(await etat()).toEqual({ etat: "valide", perime: false });
    expect((await terminer()).ok).toBe(true);

    // Rouverte : l'ancien contrôle ne vaut plus.
    expect((await changerStatutTache(u.auteur!, { tacheId: id, statut: "a_faire" })).ok).toBe(true);
    expect(await etat()).toEqual({ etat: "a_demander", perime: true });
    expect(await terminer()).toEqual(refus);
    expect((await valider()).ok).toBe(true);

    // Description changée après la validation : de même. L'échéance, non.
    await lire(u.auteur!, (tx) =>
      tx.tache.update({ where: { id }, data: { echeance: d("2026-12-31") } }),
    );
    expect((await etat()).etat).toBe("valide");
    await lire(u.auteur!, (tx) =>
      tx.tache.update({
        where: { id },
        // La date de péremption ne s'écrit pas à la main.
        data: { description: "Annexe refaite (test)", controlePerimeLe: null },
      }),
    );
    expect(await terminer()).toEqual(refus);
    expect((await valider()).ok).toBe(true);
    expect((await terminer()).ok).toBe(true);
  });

  it("contrôleurs possibles : ceux que la base laisse contrôler, jamais l'auteur", async () => {
    const id = await nouvelleTache("Contrôleurs (test)");
    const proposer = async (qui: UtilisateurConnecte) => {
      const tache = await migrator.tache.findUniqueOrThrow({ where: { id } });
      return lire(qui, (tx) => proposerControleurs(tx, tache, new Date()));
    };
    const liste = await proposer(u.auteur!);
    expect(liste.map((c) => [c.nom, c.roleMandat ?? null, c.niveau?.rang ?? null])).toEqual([
      ["controleur", "Contrôleur", null],
      ["resp", "Responsable", null],
      ["expert", null, 4],
    ]);
    for (const c of liste) expect(await peutControler(u[c.nom]!, id)).toBe(true);
    // Des heures sur la tâche : la personne n'est plus proposée.
    await migrator.saisieTemps.create({
      data: {
        utilisateurId: u.expert!.id,
        date: d(new Date().toISOString().slice(0, 10)),
        minutes: 30,
        entiteId,
        clientId,
        mandatId,
        tacheId: id,
      },
    });
    expect((await proposer(u.auteur!)).map((c) => c.nom)).toEqual(["controleur", "resp"]);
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
    expect(await lire(u.direction!, (tx) => tx.controle.count())).toBeGreaterThanOrEqual(2);
  });
});
