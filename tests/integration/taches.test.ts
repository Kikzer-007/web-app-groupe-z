import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import {
  changerStatutTache,
  chargerCollaborateurs,
  chargerMesTaches,
  chargerTachesClient,
  creerActivite,
  creerTache,
} from "@/lib/taches/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** Phase 1, étape 6 : activités et tâches sous RLS (entité, tâche personnelle, transitions). */

function connecte(
  u: { id: string; email: string },
  role: CodeRoleDepart,
  entites: EntiteCode[],
): UtilisateurConnecte {
  const permissions = permissionsEffectives({ actif: true, role, entites });
  return {
    id: u.id,
    email: u.email,
    prenom: "Test",
    nom: role,
    actif: true,
    roles: [role],
    entites,
    permissions,
    libellesRoles: [role],
    perimetres: {},
    superAdmin: false,
    methodeConnexion: "microsoft",
    doubleAuthentificationAConfigurer: false,
    permissionsSupplementaires: [],
    sessionId: "session-test",
    contexte: { type: "utilisateur", utilisateurId: u.id, roles: [role], entites, permissions },
  };
}

describe("activités et tâches", () => {
  let courtier: UtilisateurConnecte;
  let courtier2: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let clientId: string;

  beforeAll(async () => {
    await viderTables();
    const { entites, roles } = await insererReferentiels();
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email.split("@")[0] ?? "",
          roles: { create: { roleId: roles[role]!.id } },
          actif: true,
        },
      });
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    courtier2 = connecte(await creer("courtier2@test.local", "courtier"), "courtier", ["courtage"]);
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    await creer("admin@test.local", "administrateur");
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Boulangerie Fictive SA",
        statut: "actif",
        entites: {
          create: [
            { entiteId: entites.courtage.id, statut: "actif" },
            { entiteId: entites.fiduciaire.id, statut: "actif" },
          ],
        },
      },
    });
    clientId = client.id;
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("une activité d'entité n'est visible que par cette entité, une activité groupe par tous", async () => {
    const groupe = await creerActivite(courtier, {
      clientId,
      type: "note",
      titre: "Note groupe",
    });
    const courtage = await creerActivite(courtier, {
      clientId,
      type: "appel",
      titre: "Appel courtage",
      entite: "courtage",
      date: new Date("2026-12-01T10:00:00Z"),
    });
    expect(groupe.ok && courtage.ok).toBe(true);
    const vuesParFiduciaire = await dbPour(fiduciaire.contexte).activite.findMany({
      where: { clientId },
      select: { titre: true },
    });
    expect(vuesParFiduciaire.map((a) => a.titre)).toEqual(["Note groupe"]);
    expect(await dbPour(courtier2.contexte).activite.count({ where: { clientId } })).toBe(2);
  });

  it("refuse une activité sur une entité étrangère, côté application et côté base", async () => {
    expect(
      await creerActivite(courtier, { clientId, type: "note", titre: "x", entite: "fiduciaire" }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("entité") });
    // Même en contournant la vérification applicative, la politique RLS refuse l'insertion.
    const triche: UtilisateurConnecte = { ...courtier, entites: ["courtage", "fiduciaire"] };
    await expect(
      creerActivite(triche, { clientId, type: "note", titre: "x", entite: "fiduciaire" }),
    ).rejects.toThrow();
  });

  it("une tâche personnelle n'est visible que par son responsable et son auteur", async () => {
    const perso = await creerTache(courtier, { titre: "Ma tâche perso", priorite: "normale" });
    const confiee = await creerTache(courtier, {
      titre: "Pour le collègue",
      priorite: "haute",
      responsableId: courtier2.id,
      echeance: new Date("2020-01-01T00:00:00Z"),
    });
    expect(perso.ok && confiee.ok).toBe(true);

    const miennes = await chargerMesTaches(dbPour(courtier.contexte), courtier.id);
    expect(miennes.miennes.map((t) => t.titre)).toEqual(["Ma tâche perso"]);
    expect(miennes.confiees.map((t) => t.titre)).toEqual(["Pour le collègue"]);

    const collegue = await chargerMesTaches(dbPour(courtier2.contexte), courtier2.id);
    expect(collegue.miennes.map((t) => t.titre)).toEqual(["Pour le collègue"]);
    expect(collegue.confiees).toEqual([]);

    expect(await dbPour(fiduciaire.contexte).tache.count()).toBe(0);
  });

  it("une tâche d'entité sur un client est visible par l'entité, une tâche groupe par tous", async () => {
    const r = await creerTache(courtier, {
      clientId,
      titre: "Relance police",
      entite: "courtage",
      priorite: "normale",
    });
    const g = await creerTache(courtier, {
      clientId,
      titre: "Rendez-vous annuel",
      priorite: "basse",
    });
    expect(r.ok && g.ok).toBe(true);
    expect(
      (await chargerTachesClient(dbPour(fiduciaire.contexte), clientId)).map((t) => t.titre),
    ).toEqual(["Rendez-vous annuel"]);
    expect(
      (await chargerTachesClient(dbPour(courtier2.contexte), clientId)).map((t) => t.titre).sort(),
    ).toEqual(["Relance police", "Rendez-vous annuel"]);
  });

  it("refuse un responsable inconnu ou hors de portée et un client invisible", async () => {
    expect(
      await creerTache(courtier, {
        titre: "x",
        priorite: "normale",
        responsableId: "00000000-0000-7000-8000-000000000000",
      }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("Responsable") });
    expect(
      await creerTache(courtier, { titre: "x", priorite: "normale", clientNumero: "Z-000999" }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("Z-000999") });
    // Le responsable doit partager une entité : la fiduciaire ne voit pas le courtier.
    expect(
      await creerTache(fiduciaire, { titre: "x", priorite: "normale", responsableId: courtier.id }),
    ).toMatchObject({ ok: false });
  });

  it("applique les transitions de statut et horodate la fin", async () => {
    const perso = await migrator.tache.findFirstOrThrow({ where: { titre: "Ma tâche perso" } });
    expect(
      await changerStatutTache(courtier, { tacheId: perso.id, statut: "en_cours" }),
    ).toMatchObject({ ok: true });
    expect(
      await changerStatutTache(courtier, { tacheId: perso.id, statut: "terminee" }),
    ).toMatchObject({ ok: true });
    const terminee = await migrator.tache.findUniqueOrThrow({ where: { id: perso.id } });
    expect(terminee.statut).toBe("terminee");
    expect(terminee.termineeLe).not.toBeNull();
    expect(
      await changerStatutTache(courtier, { tacheId: perso.id, statut: "en_cours" }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("Terminée") });
    expect(
      await changerStatutTache(courtier, { tacheId: perso.id, statut: "a_faire" }),
    ).toMatchObject({ ok: true });
    expect(
      (await migrator.tache.findUniqueOrThrow({ where: { id: perso.id } })).termineeLe,
    ).toBeNull();
    // La fiduciaire ne voit pas cette tâche : introuvable.
    expect(
      await changerStatutTache(fiduciaire, { tacheId: perso.id, statut: "annulee" }),
    ).toMatchObject({ ok: false, erreur: "Tâche introuvable." });
    const journal = await migrator.journalAudit.count({
      where: { ressource: "tache", ressourceId: perso.id, action: "modification" },
    });
    expect(journal).toBe(3);
  });

  it("liste les collaborateurs visibles, sans l'administrateur", async () => {
    const vus = await chargerCollaborateurs(dbPour(courtier.contexte));
    expect(vus.map((u) => u.prenom).sort()).toEqual(["courtier", "courtier2"]);
  });
});
