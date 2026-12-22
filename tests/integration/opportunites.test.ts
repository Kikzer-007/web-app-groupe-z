import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import {
  changerStatutOpportunite,
  chargerMesRecommandations,
  chargerPipeline,
  creerOpportunite,
} from "@/lib/opportunites/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 3, étape 4 : opportunités sous RLS. Création manuelle, recommandation
 * interne (le recommandant ne voit que le statut), transitions, passage en
 * service détenu, cloisonnement par entité.
 */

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

describe("opportunités et pipeline", () => {
  let courtier: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let informaticien: UtilisateurConnecte;
  let clientId: string;
  let entites: Awaited<ReturnType<typeof insererReferentiels>>["entites"];

  beforeAll(async () => {
    await viderTables();
    const referentiels = await insererReferentiels();
    entites = referentiels.entites;
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email.split("@")[0] ?? "",
          roles: { create: { roleId: referentiels.roles[role]!.id } },
          actif: true,
        },
      });
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    informaticien = connecte(
      await creer("informaticien@test.local", "informaticien"),
      "informaticien",
      ["informatique"],
    );
    // La fiduciaire a un responsable par défaut ; l'informatique n'en a pas.
    await migrator.entite.update({
      where: { code: "fiduciaire" },
      data: { responsableDefautId: fiduciaire.id },
    });
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Boulangerie Fictive SA",
        statut: "actif",
        entites: { create: [{ entiteId: entites.courtage.id, statut: "actif" }] },
      },
    });
    clientId = client.id;
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("une création manuelle pour mon entité apparaît dans mon pipeline, pas dans celui d'une autre entité", async () => {
    const cree = await creerOpportunite(courtier, {
      clientNumero: "Z-000001",
      entite: "courtage",
      service: "prevoyance_lpp",
      titre: "Prévoyance LPP",
      montantEstime: 1250.5,
    });
    expect(cree).toMatchObject({ ok: true, message: "Opportunité créée." });
    const pipeline = await chargerPipeline(dbPour(courtier.contexte), courtier, {});
    const detectees = pipeline.colonnes.find((c) => c.statut === "detectee")?.cartes ?? [];
    expect(detectees).toHaveLength(1);
    expect(detectees[0]).toMatchObject({
      titre: "Prévoyance LPP",
      origine: "manuelle",
      serviceLibelle: "Prévoyance LPP",
      montantEstime: 1250.5,
      titulaire: { numero: "Z-000001", prospectId: null },
      responsable: "courtier Test",
    });
    const autre = await chargerPipeline(dbPour(fiduciaire.contexte), fiduciaire, {});
    expect(autre.colonnes.every((c) => c.cartes.length === 0)).toBe(true);
    expect(await dbPour(fiduciaire.contexte).opportunite.count()).toBe(0);
  });

  it("une recommandation à une autre entité va à son responsable ; le recommandant n'en voit que le statut", async () => {
    const cree = await creerOpportunite(courtier, {
      clientNumero: "Z-000001",
      entite: "fiduciaire",
      service: "salaires",
      titre: "Gestion des salaires",
      description: "Le client embauche.",
    });
    expect(cree).toMatchObject({ ok: true, message: "Recommandation transmise." });

    // Chez la fiduciaire : dans le pipeline, avec le nom du recommandant.
    const pipeline = await chargerPipeline(dbPour(fiduciaire.contexte), fiduciaire, {});
    const detectees = pipeline.colonnes.find((c) => c.statut === "detectee")?.cartes ?? [];
    expect(detectees.map((c) => c.titre)).toEqual(["Gestion des salaires"]);
    expect(detectees[0]).toMatchObject({
      origine: "recommandation",
      responsable: "fiduciaire Test",
      recommandePar: "Collaborateur d'une autre entité",
    });

    // Chez le courtier : pas dans son pipeline, seulement dans « Mes recommandations ».
    const sien = await chargerPipeline(dbPour(courtier.contexte), courtier, {});
    expect(sien.colonnes.flatMap((c) => c.cartes).map((c) => c.titre)).toEqual(["Prévoyance LPP"]);
    const recommandations = await chargerMesRecommandations(dbPour(courtier.contexte), courtier.id);
    expect(recommandations).toHaveLength(1);
    expect(recommandations[0]).toMatchObject({
      client: "Boulangerie Fictive SA",
      entite: "fiduciaire",
      statut: "detectee",
    });
    expect(Object.keys(recommandations[0] ?? {}).sort()).toEqual([
      "client",
      "creeLe",
      "entite",
      "id",
      "statut",
    ]);

    // Le recommandant ne peut pas la modifier (RLS : seule l'entité cible).
    const id = detectees[0]?.id ?? "";
    await expect(
      dbPour(courtier.contexte).opportunite.update({
        where: { id },
        data: { statut: "proposee" },
      }),
    ).rejects.toThrow();
  });

  it("une recommandation sans destinataire est refusée", async () => {
    expect(
      await creerOpportunite(courtier, {
        clientNumero: "Z-000001",
        entite: "informatique",
        service: "securite",
        titre: "Audit de sécurité",
      }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("Aucun destinataire") });
    expect(
      await creerOpportunite(courtier, {
        clientNumero: "Z-000099",
        entite: "courtage",
        service: "hypotheques",
        titre: "Hypothèque",
      }),
    ).toMatchObject({ ok: false, erreur: "Client Z-000099 introuvable." });
  });

  it("les transitions sont contrôlées, la perte garde son motif, la réouverture l'efface", async () => {
    const db = dbPour(courtier.contexte);
    const o = await db.opportunite.findFirstOrThrow({
      where: { titre: "Prévoyance LPP" },
      select: { id: true },
    });
    expect(
      await changerStatutOpportunite(courtier, {
        opportuniteId: o.id,
        statut: "signee",
        ajouterService: false,
      }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("impossible") });
    const prix = await db.motifPerte.findUniqueOrThrow({ where: { code: "prix" } });
    expect(
      await changerStatutOpportunite(courtier, {
        opportuniteId: o.id,
        statut: "perdue",
        motifPerteId: prix.id,
        motifPerte: "Trop cher",
        ajouterService: false,
      }),
    ).toMatchObject({ ok: true });
    expect(
      await db.opportunite.findUniqueOrThrow({
        where: { id: o.id },
        select: { motifPerte: true, motifPerteId: true },
      }),
    ).toEqual({ motifPerte: "Trop cher", motifPerteId: prix.id });
    const pipeline = await chargerPipeline(db, courtier, {});
    expect(pipeline.perdues.map((c) => c.motifPerte)).toEqual(["Prix — Trop cher"]);

    expect(
      await changerStatutOpportunite(courtier, {
        opportuniteId: o.id,
        statut: "detectee",
        ajouterService: false,
      }),
    ).toMatchObject({ ok: true });
    expect(
      await db.opportunite.findUniqueOrThrow({
        where: { id: o.id },
        select: { motifPerte: true, motifPerteId: true, statut: true },
      }),
    ).toEqual({ motifPerte: null, motifPerteId: null, statut: "detectee" });

    // Le motif du référentiel suffit, sans précision (refusé par la base avant l'étape 5.5).
    expect(
      await changerStatutOpportunite(courtier, {
        opportuniteId: o.id,
        statut: "perdue",
        motifPerteId: prix.id,
        ajouterService: false,
      }),
    ).toMatchObject({ ok: true });
    expect(
      await changerStatutOpportunite(courtier, {
        opportuniteId: o.id,
        statut: "detectee",
        ajouterService: false,
      }),
    ).toMatchObject({ ok: true });
  });

  it("la signature avec « ajouter le service » active le service chez le client", async () => {
    const db = dbPour(fiduciaire.contexte);
    const o = await db.opportunite.findFirstOrThrow({
      where: { titre: "Gestion des salaires" },
      select: { id: true },
    });
    for (const statut of ["proposee", "offre_en_cours"] as const) {
      expect(
        await changerStatutOpportunite(fiduciaire, {
          opportuniteId: o.id,
          statut,
          ajouterService: false,
        }),
      ).toMatchObject({ ok: true });
    }
    expect(
      await changerStatutOpportunite(fiduciaire, {
        opportuniteId: o.id,
        statut: "signee",
        ajouterService: true,
      }),
    ).toMatchObject({ ok: true, message: expect.stringContaining("Service ajouté") });
    const lien = await migrator.clientEntite.findUniqueOrThrow({
      where: { clientId_entiteId: { clientId, entiteId: entites.fiduciaire.id } },
      select: { statut: true, services: true, depuis: true },
    });
    expect(lien.statut).toBe("actif");
    expect(lien.services).toEqual(["salaires"]);
    expect(lien.depuis).not.toBeNull();
    // Relation fiduciaire devenue active : événement interne « nouveau mandat fiduciaire ».
    const evenement = await migrator.evenementMetier.findFirst({
      where: { clientId, type: "mandat_fiduciaire_nouveau" },
      select: { source: true, donnees: true },
    });
    expect(evenement?.source).toBe("webapp");
    expect(evenement?.donnees).toMatchObject({ services: ["salaires"] });

    // Le recommandant voit le statut final, rien de plus.
    const recommandations = await chargerMesRecommandations(dbPour(courtier.contexte), courtier.id);
    expect(recommandations[0]?.statut).toBe("signee");
    // Signée : plus aucune transition.
    expect(
      await changerStatutOpportunite(fiduciaire, {
        opportuniteId: o.id,
        statut: "perdue",
        motifPerte: "x",
        ajouterService: false,
      }),
    ).toMatchObject({ ok: false });
  });

  it("les filtres (service, origine, responsable) restreignent le pipeline", async () => {
    await creerOpportunite(courtier, {
      clientNumero: "Z-000001",
      entite: "courtage",
      service: "hypotheques",
      titre: "Hypothèque",
    });
    const db = dbPour(courtier.contexte);
    const tous = await chargerPipeline(db, courtier, {});
    expect(tous.colonnes.flatMap((c) => c.cartes)).toHaveLength(2);
    const parService = await chargerPipeline(db, courtier, { service: "hypotheques" });
    expect(parService.colonnes.flatMap((c) => c.cartes).map((c) => c.titre)).toEqual([
      "Hypothèque",
    ]);
    expect(
      (await chargerPipeline(db, courtier, { origine: "regle" })).colonnes.flatMap((c) => c.cartes),
    ).toHaveLength(0);
    expect(
      (await chargerPipeline(db, courtier, { responsable: informaticien.id })).colonnes.flatMap(
        (c) => c.cartes,
      ),
    ).toHaveLength(0);
    // L'informaticien n'a rien dans son pipeline et ne lit aucune opportunité.
    expect(await dbPour(informaticien.contexte).opportunite.count()).toBe(0);
  });

  it("chaque écriture est journalisée avec l'auteur", async () => {
    const lignes = await migrator.journalAudit.findMany({
      where: { ressource: "opportunite" },
      select: { action: true, utilisateurId: true },
    });
    expect(lignes.length).toBeGreaterThanOrEqual(8);
    expect(lignes.every((l) => l.utilisateurId !== null)).toBe(true);
  });
});
