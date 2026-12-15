import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import {
  chargerDemandesClient,
  chargerEcheancesListe,
  chargerEcheancesMois,
  creerEcheance,
  demanderPiece,
  envoyerRelancesDues,
  modifierEcheance,
  traiterDemande,
} from "@/lib/echeances/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 3, étape 5 : échéances et relances sous RLS, envoi des relances dues
 * (courriel journal au client, tâche au collaborateur), collecte de pièces.
 */

const jour = (iso: string) => new Date(`${iso}T00:00:00Z`);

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

describe("échéances, relances et pièces", () => {
  let fiduciaire: UtilisateurConnecte;
  let courtier: UtilisateurConnecte;
  let clientId: string;
  let sansEmailId: string;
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
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Boulangerie Fictive SA",
        email: "contact@boulangerie-fictive.test",
        statut: "actif",
        entites: { create: [{ entiteId: entites.fiduciaire.id, statut: "actif" }] },
      },
    });
    clientId = client.id;
    const sansEmail = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000002",
        type: "societe",
        nom: "Garage Fictif Sàrl",
        statut: "actif",
      },
    });
    sansEmailId = sansEmail.id;
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("crée une échéance avec ses relances, visible dans le mois et la liste de son entité seulement", async () => {
    const cree = await creerEcheance(
      fiduciaire,
      {
        clientNumero: "Z-000001",
        entite: "fiduciaire",
        type: "tva",
        libelle: "Décompte TVA T4",
        date: jour("2027-01-31"),
        relancesClient: true,
        relancesCollaborateur: true,
      },
      jour("2026-12-09"),
    );
    expect(cree).toMatchObject({ ok: true, message: "Échéance créée, 5 relances planifiées." });
    const db = dbPour(fiduciaire.contexte);
    const mois = await chargerEcheancesMois(db, fiduciaire, {}, "2027-01");
    expect(mois.map((e) => e.libelle)).toEqual(["Décompte TVA T4"]);
    expect(mois[0]?.relances.map((r) => r.joursAvant)).toEqual([30, 10, 7, 3, 0]);
    const liste = await chargerEcheancesListe(db, fiduciaire, {}, jour("2026-12-09"));
    expect(liste).toHaveLength(1);
    expect(await chargerEcheancesMois(dbPour(courtier.contexte), courtier, {}, "2027-01")).toEqual(
      [],
    );
    expect(await dbPour(courtier.contexte).echeance.count()).toBe(0);
    expect(await dbPour(courtier.contexte).relance.count()).toBe(0);
  });

  it("refuse une échéance pour une entité étrangère, côté application et côté base", async () => {
    expect(
      await creerEcheance(courtier, {
        clientNumero: "Z-000001",
        entite: "fiduciaire",
        type: "tva",
        libelle: "Intrusion",
        date: jour("2027-01-31"),
        relancesClient: false,
        relancesCollaborateur: false,
      }),
    ).toMatchObject({ ok: false, erreur: expect.stringContaining("entité") });
    const triche: UtilisateurConnecte = { ...courtier, entites: ["courtage", "fiduciaire"] };
    await expect(
      creerEcheance(triche, {
        clientNumero: "Z-000001",
        entite: "fiduciaire",
        type: "tva",
        libelle: "Intrusion",
        date: jour("2027-01-31"),
        relancesClient: false,
        relancesCollaborateur: false,
      }),
    ).rejects.toThrow();
  });

  it("déplacer la date replanifie les relances prévues ; traiter l'échéance les annule", async () => {
    const db = dbPour(fiduciaire.contexte);
    const e = await db.echeance.findFirstOrThrow({
      where: { libelle: "Décompte TVA T4" },
      select: { id: true },
    });
    expect(
      await modifierEcheance(
        fiduciaire,
        {
          echeanceId: e.id,
          libelle: "Décompte TVA T4",
          date: jour("2027-02-28"),
          statut: "en_cours",
          relancesClient: true,
          relancesCollaborateur: false,
        },
        jour("2026-12-09"),
      ),
    ).toMatchObject({ ok: true });
    const relances = await db.relance.findMany({
      where: { echeanceId: e.id },
      orderBy: [{ destinataire: "asc" }, { joursAvant: "desc" }],
    });
    expect(
      relances.map(
        (r) =>
          `${r.destinataire}:${r.joursAvant}:${r.prevueLe.toISOString().slice(0, 10)}:${r.statut}`,
      ),
    ).toEqual([
      "client:30:2027-01-29:prevue",
      "client:10:2027-02-18:prevue",
      "client:3:2027-02-25:prevue",
      "collaborateur:7:2027-01-24:annulee",
      "collaborateur:0:2027-01-31:annulee",
    ]);
    expect(
      await modifierEcheance(fiduciaire, {
        echeanceId: e.id,
        libelle: "Décompte TVA T4",
        date: jour("2027-02-28"),
        statut: "traitee",
        relancesClient: true,
        relancesCollaborateur: true,
      }),
    ).toMatchObject({ ok: true });
    expect(await db.relance.count({ where: { echeanceId: e.id, statut: "prevue" } })).toBe(0);
  });

  it("envoie les relances dues : courriel au client, tâche au collaborateur, échec sans adresse", async () => {
    await creerEcheance(
      fiduciaire,
      {
        clientNumero: "Z-000001",
        entite: "fiduciaire",
        type: "bouclement",
        libelle: "Bouclement 2026",
        date: jour("2027-01-10"),
        relancesClient: true,
        relancesCollaborateur: true,
      },
      jour("2026-12-01"),
    );
    await creerEcheance(
      fiduciaire,
      {
        clientNumero: "Z-000002",
        entite: "fiduciaire",
        type: "tva",
        libelle: "TVA garage",
        date: jour("2027-01-10"),
        relancesClient: true,
        relancesCollaborateur: false,
      },
      jour("2026-12-01"),
    );
    // Au 03.01.2027 : J-7 collaborateur et J-10 client (prévues le 31.12 et le 03.01) sont dues ; J-30 (11.12) aussi.
    const bilan = await envoyerRelancesDues({ aujourdhui: jour("2027-01-03") });
    expect(bilan).toEqual({ dues: 5, envoyees: 3, echecs: 2 });
    const db = dbPour(fiduciaire.contexte);
    const bouclement = await db.echeance.findFirstOrThrow({
      where: { libelle: "Bouclement 2026" },
      select: { id: true, relances: { orderBy: [{ prevueLe: "asc" }] } },
    });
    expect(bouclement.relances.map((r) => `${r.destinataire}:${r.joursAvant}:${r.statut}`)).toEqual(
      [
        "client:30:envoyee",
        "client:10:envoyee",
        "collaborateur:7:envoyee",
        "client:3:prevue",
        "collaborateur:0:prevue",
      ],
    );
    const tache = await db.tache.findFirstOrThrow({
      where: { relanceId: { not: null } },
      select: {
        titre: true,
        responsableId: true,
        priorite: true,
        clientId: true,
        creeParId: true,
        relance: { select: { echeanceId: true } },
      },
    });
    expect(tache).toMatchObject({
      titre: "Échéance dans 7 jours : Bouclement 2026 (Boulangerie Fictive SA)",
      responsableId: fiduciaire.id,
      priorite: "normale",
      clientId,
      creeParId: null,
      relance: { echeanceId: bouclement.id },
    });
    const garage = await db.relance.findMany({
      where: { echeance: { clientId: sansEmailId } },
      orderBy: [{ prevueLe: "asc" }],
    });
    expect(garage.map((r) => `${r.joursAvant}:${r.statut}:${r.message ?? ""}`)).toEqual([
      "30:echec:Le client n'a pas d'adresse e-mail.",
      "10:echec:Le client n'a pas d'adresse e-mail.",
      "3:prevue:",
    ]);
    // Idempotent : un second passage ne renvoie rien.
    expect(await envoyerRelancesDues({ aujourdhui: jour("2027-01-03") })).toEqual({
      dues: 0,
      envoyees: 0,
      echecs: 0,
    });
    // Journal : l'acteur système « relances » a écrit les relances et la tâche.
    const journal = await migrator.journalAudit.count({
      where: { acteurType: "systeme", acteurLibelle: "relances", ressource: "tache" },
    });
    expect(journal).toBeGreaterThanOrEqual(1);
  });

  it("collecte de pièces : demande, document joint de la bonne catégorie, refus commenté, validation", async () => {
    const db = dbPour(fiduciaire.contexte);
    const echeance = await db.echeance.findFirstOrThrow({
      where: { libelle: "Bouclement 2026" },
      select: { id: true },
    });
    const demande = await demanderPiece(fiduciaire, {
      clientId,
      entite: "fiduciaire",
      libelle: "Relevés bancaires 2026",
      categorieAttendue: "comptable",
      attenduePour: jour("2026-12-31"),
      echeanceId: echeance.id,
    });
    expect(demande).toMatchObject({ ok: true });
    const demandeId = demande.ok ? demande.id : "";
    const police = await migrator.document.create({
      data: {
        clientId,
        nom: "police.pdf",
        categorie: "police",
        mimeType: "application/pdf",
        taille: 10,
        sha256: "a".repeat(64),
        cleStockage: `clients/${clientId}/doc-police`,
        deposeParId: fiduciaire.id,
      },
      select: { id: true },
    });
    const releves = await migrator.document.create({
      data: {
        clientId,
        entiteId: entites.fiduciaire.id,
        nom: "releves.pdf",
        categorie: "comptable",
        mimeType: "application/pdf",
        taille: 10,
        sha256: "b".repeat(64),
        cleStockage: `clients/${clientId}/doc-releves`,
        deposeParId: fiduciaire.id,
      },
      select: { id: true },
    });
    expect(await traiterDemande(fiduciaire, { demandeId, action: "valider" })).toMatchObject({
      ok: false,
    });
    expect(
      await traiterDemande(fiduciaire, { demandeId, action: "joindre", documentId: police.id }),
    ).toMatchObject({
      ok: false,
      erreur: expect.stringContaining("catégorie"),
    });
    expect(
      await traiterDemande(fiduciaire, { demandeId, action: "joindre", documentId: releves.id }),
    ).toMatchObject({ ok: true });
    expect(
      await traiterDemande(fiduciaire, {
        demandeId,
        action: "refuser",
        commentaire: "Il manque décembre",
      }),
    ).toMatchObject({ ok: true });
    let demandes = await chargerDemandesClient(db, clientId);
    expect(demandes[0]).toMatchObject({
      statut: "refusee",
      commentaireRefus: "Il manque décembre",
      document: { nom: "releves.pdf" },
      echeance: { libelle: "Bouclement 2026" },
      demandeePar: "fiduciaire Test",
    });
    expect(
      await traiterDemande(fiduciaire, { demandeId, action: "joindre", documentId: releves.id }),
    ).toMatchObject({ ok: true });
    expect(await traiterDemande(fiduciaire, { demandeId, action: "valider" })).toMatchObject({
      ok: true,
      message: "Pièce validée.",
    });
    demandes = await chargerDemandesClient(db, clientId);
    expect(demandes[0]?.statut).toBe("validee");
    // Le courtier ne voit pas la demande de la fiduciaire et ne peut pas en créer pour elle.
    expect(await chargerDemandesClient(dbPour(courtier.contexte), clientId)).toEqual([]);
    expect(
      await demanderPiece(courtier, {
        clientId,
        entite: "fiduciaire",
        libelle: "Intrusion",
        categorieAttendue: "autre",
      }),
    ).toMatchObject({ ok: false });
  });
});
