import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { ajouterJoursOuvrables, aujourdhuiUtc } from "@/lib/taches/regles";
import {
  ajouterDependance,
  changerStatutTache,
  chargerMesTaches,
  chargerTache,
  commenterTache,
  creerTache,
  modifierCommentaire,
  modifierTache,
  retirerDependance,
} from "@/lib/taches/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** FMS lot 2, étape 2.1 : statuts, dépendances et déblocage, commentaires, réassignation. */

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

describe("tâches enrichies", () => {
  let courtier: UtilisateurConnecte;
  let courtier2: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let clientId: string;

  const creer = async (u: UtilisateurConnecte, titre: string, extra: object = {}) => {
    const r = await creerTache(u, { titre, priorite: "normale", ...extra });
    if (!r.ok) throw new Error(r.erreur);
    return r.id;
  };
  const statut = async (id: string) =>
    (await migrator.tache.findUniqueOrThrow({ where: { id } })).statut;

  beforeAll(async () => {
    await viderTables();
    const { entites, roles } = await insererReferentiels();
    const nouveau = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email.split("@")[0] ?? "",
          roles: { create: { roleId: roles[role]!.id } },
          actif: true,
        },
      });
    courtier = connecte(await nouveau("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    courtier2 = connecte(await nouveau("courtier2@test.local", "courtier"), "courtier", [
      "courtage",
    ]);
    fiduciaire = connecte(await nouveau("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Menuiserie Fictive SA",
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

  it("une tâche bloquée passe en attente, sort de « Mes tâches » et se débloque à la fin de l'autre", async () => {
    const a = await creer(courtier, "Préparer les pièces");
    const b = await creer(courtier, "Envoyer l'offre", { dureePrevue: 90 });
    expect(await ajouterDependance(courtier, { tacheId: b, bloqueeParId: a })).toMatchObject({
      ok: true,
    });
    expect(await statut(b)).toBe("en_attente");
    const mes = await chargerMesTaches(dbPour(courtier.contexte), courtier.id);
    expect(mes.miennes.map((t) => t.id)).not.toContain(b);
    expect(mes.bloquees.map((t) => t.id)).toContain(b);

    // Ni « Commencer » ni « Attendre le client » sur une tâche bloquée.
    expect(await changerStatutTache(courtier, { tacheId: b, statut: "en_cours" })).toMatchObject({
      ok: false,
    });
    // Une modification de statut directe en base est ramenée à « en attente ».
    await migrator.$executeRawUnsafe(`UPDATE tache SET statut = 'a_faire' WHERE id = $1`, b);
    expect(await statut(b)).toBe("en_attente");

    // Délai au déblocage : 3 jours ouvrables.
    expect(
      await modifierTache(courtier, {
        tacheId: b,
        titre: "Envoyer l'offre",
        priorite: "haute",
        responsableId: courtier.id,
        dureePrevue: 90,
        delaiDeblocage: 3,
      }),
    ).toMatchObject({ ok: true });

    expect(await changerStatutTache(courtier, { tacheId: a, statut: "terminee" })).toMatchObject({
      ok: true,
    });
    const debloquee = await migrator.tache.findUniqueOrThrow({ where: { id: b } });
    expect(debloquee.statut).toBe("a_faire");
    expect(debloquee.debloqueeLe).not.toBeNull();
    expect(debloquee.echeance?.toISOString().slice(0, 10)).toBe(
      ajouterJoursOuvrables(aujourdhuiUtc(), 3).toISOString().slice(0, 10),
    );
    expect(debloquee.dureePrevueMinutes).toBe(90);
  });

  it("attend toutes les tâches bloquantes ; une annulation débloque aussi", async () => {
    const a = await creer(courtier, "Bilan");
    const b = await creer(courtier, "Annexe");
    const c = await creer(courtier, "Bouclement");
    await ajouterDependance(courtier, { tacheId: c, bloqueeParId: a });
    await ajouterDependance(courtier, { tacheId: c, bloqueeParId: b });
    await changerStatutTache(courtier, { tacheId: a, statut: "terminee" });
    expect(await statut(c)).toBe("en_attente");
    await changerStatutTache(courtier, { tacheId: b, statut: "annulee" });
    expect(await statut(c)).toBe("a_faire");
  });

  it("retirer la dernière dépendance ouverte remet la tâche à faire", async () => {
    const a = await creer(courtier, "Relancer");
    const b = await creer(courtier, "Classer");
    const lien = await ajouterDependance(courtier, { tacheId: b, bloqueeParId: a });
    expect(await statut(b)).toBe("en_attente");
    expect(lien.ok && (await retirerDependance(courtier, lien.id))).toMatchObject({ ok: true });
    expect(await statut(b)).toBe("a_faire");
  });

  it("refuse les boucles, l'auto-blocage, les doublons et une tâche close", async () => {
    const c = await creer(courtier, "C");
    const d = await creer(courtier, "D");
    const e = await creer(courtier, "E");
    await ajouterDependance(courtier, { tacheId: d, bloqueeParId: c });
    await ajouterDependance(courtier, { tacheId: e, bloqueeParId: d });
    expect(await ajouterDependance(courtier, { tacheId: c, bloqueeParId: e })).toEqual({
      ok: false,
      erreur: "Cette dépendance créerait une boucle entre les tâches.",
    });
    expect(await ajouterDependance(courtier, { tacheId: c, bloqueeParId: c })).toMatchObject({
      ok: false,
    });
    expect(await ajouterDependance(courtier, { tacheId: d, bloqueeParId: c })).toEqual({
      ok: false,
      erreur: "Cette dépendance existe déjà.",
    });
    // En base aussi, sans passer par le service.
    await expect(
      migrator.tacheDependance.create({ data: { tacheId: c, bloqueeParId: e } }),
    ).rejects.toThrow(/boucle/);
    const close = await creer(courtier, "Close");
    await changerStatutTache(courtier, { tacheId: close, statut: "annulee" });
    expect(await ajouterDependance(courtier, { tacheId: close, bloqueeParId: c })).toEqual({
      ok: false,
      erreur: "Une tâche terminée ou annulée ne peut plus être bloquée.",
    });
  });

  it("débloque la tâche d'un collègue, même invisible pour celui qui termine", async () => {
    const mienne = await creer(courtier, "Ma part");
    const sienne = await creer(courtier2, "Sa part");
    // Le collègue voit sa tâche et la mienne ? Non : tâches personnelles. On lie en base.
    await migrator.tacheDependance.create({ data: { tacheId: sienne, bloqueeParId: mienne } });
    expect(await statut(sienne)).toBe("en_attente");
    expect(await chargerTache(dbPour(courtier.contexte), sienne)).toBeNull();
    await changerStatutTache(courtier, { tacheId: mienne, statut: "terminee" });
    expect(await statut(sienne)).toBe("a_faire");
    // Il ne peut pas lier une tâche qu'il ne voit pas.
    const autre = await creer(courtier, "Invisible");
    expect(await ajouterDependance(courtier2, { tacheId: sienne, bloqueeParId: autre })).toEqual({
      ok: false,
      erreur: "Tâche introuvable.",
    });
  });

  it("horodate l'attente du client et l'efface à la reprise", async () => {
    const t = await creer(courtier, "Attendre les relevés", { clientId, entite: "courtage" });
    await changerStatutTache(courtier, { tacheId: t, statut: "attente_client" });
    const enAttente = await migrator.tache.findUniqueOrThrow({ where: { id: t } });
    expect(enAttente.statut).toBe("attente_client");
    expect(enAttente.attenteClientDepuis).not.toBeNull();
    const mes = await chargerMesTaches(dbPour(courtier.contexte), courtier.id);
    expect(mes.miennes.map((x) => x.id)).toContain(t);
    await changerStatutTache(courtier, { tacheId: t, statut: "en_cours" });
    expect(
      (await migrator.tache.findUniqueOrThrow({ where: { id: t } })).attenteClientDepuis,
    ).toBeNull();
    // Directement en base : « en attente » sans tâche bloquante est refusé.
    await expect(
      migrator.$executeRawUnsafe(`UPDATE tache SET statut = 'en_attente' WHERE id = $1`, t),
    ).rejects.toThrow(/en attente/);
  });

  it("réassigne une tâche à un collègue visible, pas à un collaborateur hors de portée", async () => {
    const t = await creer(courtier, "Dossier sinistre", { clientId, entite: "courtage" });
    const base = { tacheId: t, titre: "Dossier sinistre", priorite: "normale" as const };
    expect(await modifierTache(courtier, { ...base, responsableId: fiduciaire.id })).toMatchObject({
      ok: false,
      erreur: "Responsable introuvable ou inactif.",
    });
    expect(await modifierTache(courtier, { ...base, responsableId: courtier2.id })).toMatchObject({
      ok: true,
    });
    const mes2 = await chargerMesTaches(dbPour(courtier2.contexte), courtier2.id);
    expect(mes2.miennes.map((x) => x.id)).toContain(t);
    const mes = await chargerMesTaches(dbPour(courtier.contexte), courtier.id);
    expect(mes.confiees.map((x) => x.id)).toContain(t);
    // La fiduciaire ne voit pas cette tâche de courtage.
    expect(
      await modifierTache(fiduciaire, { ...base, responsableId: fiduciaire.id }),
    ).toMatchObject({ ok: false, erreur: "Tâche introuvable." });
    // Durée prévue au quart d'heure, en base aussi.
    await expect(
      migrator.tache.update({ where: { id: t }, data: { dureePrevueMinutes: 10 } }),
    ).rejects.toThrow();
  });

  it("commentaires : visibles avec la tâche, modifiables par l'auteur 15 minutes, texte hors du journal", async () => {
    const t = await creer(courtier, "Renouvellement RC", { clientId, entite: "courtage" });
    const c = await commenterTache(courtier, { tacheId: t, texte: "Le client hésite." });
    expect(c.ok).toBe(true);
    const commentaireId = c.ok ? c.id : "";

    const vue2 = await chargerTache(dbPour(courtier2.contexte), t);
    expect(vue2?.commentaires.map((x) => x.texte)).toEqual(["Le client hésite."]);
    expect(await chargerTache(dbPour(fiduciaire.contexte), t)).toBeNull();
    expect(
      await dbPour(fiduciaire.contexte).tacheCommentaire.count({ where: { tacheId: t } }),
    ).toBe(0);
    expect(await commenterTache(fiduciaire, { tacheId: t, texte: "x" })).toEqual({
      ok: false,
      erreur: "Tâche introuvable.",
    });

    // Un collègue ne modifie pas le commentaire d'un autre.
    expect(await modifierCommentaire(courtier2, commentaireId, "Changé")).toMatchObject({
      ok: false,
    });
    expect(await modifierCommentaire(courtier, commentaireId, "Le client hésite encore.")).toEqual({
      ok: true,
      id: t,
    });

    // Passé 15 minutes : figé, même pour l'auteur.
    // La date d'un commentaire est figée : on crée en base un commentaire ancien.
    const ancien = await migrator.tacheCommentaire.create({
      data: {
        tacheId: t,
        auteurId: courtier.id,
        texte: "Ancien",
        createdAt: new Date(Date.now() - 20 * 60 * 1000),
      },
    });
    expect(await modifierCommentaire(courtier, ancien.id, "Corrigé")).toMatchObject({
      ok: false,
    });
    expect(await modifierCommentaire(courtier, ancien.id, null)).toMatchObject({ ok: false });

    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "tache_commentaire", ressourceId: commentaireId },
    });
    expect(journal.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(journal)).not.toContain("hésite");

    // L'auteur efface son commentaire récent.
    expect(await modifierCommentaire(courtier, commentaireId, null)).toEqual({ ok: true, id: t });
    expect(await migrator.tacheCommentaire.count({ where: { id: commentaireId } })).toBe(0);
  });
});
