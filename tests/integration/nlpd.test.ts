import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, transactionPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { creerStockageLocal } from "@/lib/documents/stockage/local";
import { deposerDocument } from "@/lib/documents/service";
import {
  apercuEffacement,
  chargerDossierClient,
  chargerDurees,
  executerEffacement,
  exporterClient,
  modifierDuree,
} from "@/lib/nlpd/service";
import { lireZip } from "@/lib/nlpd/zip";
import { commenterTache, creerActivite, creerTache } from "@/lib/taches/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 1, étape 8 : l'export contient toutes les données du client et rien
 * d'un autre ; l'effacement anonymise la fiche, efface les lignes liées,
 * conserve les documents sous obligation légale, pseudonymise le journal.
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

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
const AUJOURDHUI = new Date("2026-12-09T12:00:00Z");

describe("nLPD", () => {
  let racine: string;
  let stockage: ReturnType<typeof creerStockageLocal>;
  let admin: UtilisateurConnecte;
  let direction: UtilisateurConnecte;
  let courtier: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let clientId: string;
  let autreId: string;
  let docRecentId: string;
  let docAncienId: string;
  let mandatNumero: string;

  beforeAll(async () => {
    racine = await mkdtemp(path.join(tmpdir(), "groupez-nlpd-"));
    stockage = creerStockageLocal(racine);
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
    admin = connecte(await creer("admin@test.local", "administrateur"), "administrateur", []);
    direction = connecte(await creer("direction@test.local", "direction"), "direction", [
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
    const uCourtier = await creer("courtier@test.local", "courtier");
    courtier = connecte(uCourtier, "courtier", ["courtage"]);
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    await migrator.dureeConservation.createMany({
      data: [
        {
          categorie: "salaire",
          dureeMois: 120,
          baseLegale: "CO 958f",
          pointDepart: "date_document",
        },
        {
          categorie: "correspondance",
          dureeMois: 12,
          baseLegale: "nLPD 6",
          pointDepart: "fin_relation",
        },
      ],
    });
    await migrator.texteConsentement.create({
      data: {
        code: "traitement_donnees",
        version: 1,
        titre: "Traitement",
        contenu: "## T\n\nOui.",
        publieLe: new Date("2026-01-01"),
      },
    });
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "personne",
        nom: "Dupont Marie",
        prenom: "Marie",
        nomFamille: "Dupont",
        dateNaissance: new Date("1980-05-04"),
        email: "marie.dupont@exemple.test",
        telephone: "+41 21 000 00 00",
        adresseRue: "Rue Fictive",
        adresseNumero: "12",
        npa: "1000",
        localite: "Lausanne",
        statut: "actif",
        entites: {
          create: [
            { entiteId: entites.courtage.id, statut: "actif", services: ["lamal"] },
            { entiteId: entites.fiduciaire.id, statut: "actif" },
          ],
        },
        identifiantsExternes: { create: [{ systeme: "brokinsoft", identifiant: "BK-777" }] },
        affectations: {
          create: [
            {
              utilisateurId: uCourtier.id,
              entiteId: entites.courtage.id,
              role: "conseiller_principal",
            },
          ],
        },
        consentements: {
          create: [
            {
              texteId: (await migrator.texteConsentement.findFirstOrThrow()).id,
              statut: "signe",
              empreinteTexte: "e".repeat(64),
              signeLe: new Date("2026-02-01"),
            },
          ],
        },
      },
    });
    clientId = client.id;
    const autre = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000002",
        type: "societe",
        nom: "Garage Fictif Sàrl",
        raisonSociale: "Garage Fictif Sàrl",
        statut: "actif",
        entites: { create: [{ entiteId: entites.courtage.id, statut: "actif" }] },
        identifiantsExternes: { create: [{ systeme: "brokinsoft", identifiant: "BK-888" }] },
      },
    });
    autreId = autre.id;
    await migrator.clientLien.create({
      data: { clientSourceId: clientId, clientCibleId: autreId, type: "dirigeant" },
    });
    // Contacts (FMS lot 1, étape 1.7) : l'un propre au client, l'autre partagé.
    await migrator.contact.create({
      data: {
        nom: "Seulement",
        prenom: "Odile",
        email: "odile.seulement@exemple.test",
        clients: { create: [{ clientId, role: "comptabilite", principal: true }] },
      },
    });
    await migrator.contact.create({
      data: {
        nom: "Partage",
        prenom: "Victor",
        clients: {
          create: [
            { clientId, role: "direction" },
            { clientId: autreId, role: "direction" },
          ],
        },
      },
    });

    // Mandat fiduciaire (FMS lot 1) et heures saisies sur le client (lot 2,
    // étape 2.5), avec un commentaire qui le nomme.
    const prestation = await migrator.prestation.create({
      data: {
        code: "bouclement_nlpd",
        libelle: "Bouclement nLPD",
        entiteId: entites.fiduciaire.id,
      },
    });
    const mandat = await migrator.mandat.create({
      data: {
        clientId,
        entiteId: entites.fiduciaire.id,
        membres: { create: [{ utilisateurId: fiduciaire.id, role: "responsable" }] },
        prestations: { create: [{ prestationId: prestation.id, realisePar: "nous" }] },
      },
    });
    mandatNumero = mandat.numero;
    // Budget (FMS lot 3, étape 3.0), avec une remarque qui nomme le client ;
    // créé après les prestations, que la base vérifie.
    await migrator.budgetMandat.create({
      data: {
        mandatId: mandat.id,
        annee: 2026,
        prestationId: prestation.id,
        minutes: 1200,
        montant: "3200.00",
        remarque: "Budget de Marie",
      },
    });
    // Honoraire facturé (FMS lot 3, étape 3.1) : détaché à l'effacement (L3-7).
    await migrator.honoraire.create({
      data: {
        mandatId: mandat.id,
        entiteId: mandat.entiteId,
        prestationId: prestation.id,
        dateFacture: new Date("2026-06-30T00:00:00Z"),
        montant: "1500.00",
        numeroFacture: "FZ-NLPD-0001",
        remarque: "Facture du bouclement de Marie",
      },
    });
    // Seuil de budget franchi (FMS lot 3, étape 3.4) : écrit par le cron seul.
    await transactionPour({ type: "systeme", libelle: "test-nlpd" }, (tx) =>
      tx.alerteBudget.create({
        data: {
          mandatId: mandat.id,
          annee: 2026,
          seuil: "avertissement",
          mesure: "heures",
          part: "0.850",
        },
      }),
    );
    await transactionPour({ type: "systeme", libelle: "test-nlpd" }, (tx) =>
      tx.saisieTemps.create({
        data: {
          utilisateurId: fiduciaire.id,
          date: new Date("2026-12-08T00:00:00Z"),
          minutes: 90,
          entiteId: entites.fiduciaire.id,
          clientId,
          mandatId: mandat.id,
          prestationId: prestation.id,
          facturable: true,
          commentaire: "Bouclement de Marie",
        },
      }),
    );

    // Données d'entité par les métiers : activité courtage, tâche, document salaire (fiduciaire).
    expect(
      (
        await creerActivite(courtier, {
          clientId,
          type: "appel",
          titre: "Appel Marie",
          entite: "courtage",
        })
      ).ok,
    ).toBe(true);
    expect(
      (await creerActivite(courtier, { clientId: autreId, type: "note", titre: "Note garage" })).ok,
    ).toBe(true);
    expect(
      (await creerTache(courtier, { clientId, titre: "Rappeler Marie", priorite: "haute" })).ok,
    ).toBe(true);
    const rappel = await migrator.tache.findFirstOrThrow({ where: { titre: "Rappeler Marie" } });
    expect(
      (await commenterTache(courtier, { tacheId: rappel.id, texte: "Marie rappelle lundi." })).ok,
    ).toBe(true);
    // Contrôle qualité (FMS lot 5, étape 5.0) : détaché à l'effacement, sans commentaire.
    await migrator.controle.create({
      data: {
        tacheId: rappel.id,
        entiteId: rappel.entiteId,
        controleurId: direction.id,
        resultat: "a_corriger",
        commentaire: "Le numéro de Marie est faux.",
        // Anomalie (étape 5.1) : gardée pour les statistiques, sans description.
        anomalies: {
          create: {
            causeId: (await migrator.causeAnomalie.findFirstOrThrow()).id,
            gravite: "mineure",
            description: "Numéro de Marie à corriger.",
          },
        },
      },
    });
    // Demande client (étape 5.2), liée à la tâche : effacée avec le client.
    const courtageId = (await migrator.entite.findUniqueOrThrow({ where: { code: "courtage" } }))
      .id;
    await migrator.demandeClient.create({
      data: {
        clientId,
        entiteId: courtageId,
        categorieId: (
          await migrator.categorieDemande.create({
            data: { entiteId: courtageId, libelle: "Question", delaiJours: 3 },
          })
        ).id,
        objet: "Marie demande une attestation.",
        canal: "telephone",
        echeance: new Date("2099-01-01T00:00:00Z"),
        responsableId: courtier.id,
        tacheId: rappel.id,
      },
    });
    const recent = await deposerDocument(
      fiduciaire,
      { clientId, categorie: "salaire", sensibilite: "salaire", entite: "fiduciaire" },
      { nom: "Décompte AVS 2026.pdf", octets: PDF },
      stockage,
    );
    const ancien = await deposerDocument(
      courtier,
      { clientId, categorie: "correspondance", sensibilite: "normale", entite: "courtage" },
      { nom: "Lettre 2015.pdf", octets: PDF },
      stockage,
    );
    const garage = await deposerDocument(
      courtier,
      { clientId: autreId, categorie: "correspondance", sensibilite: "normale", entite: undefined },
      { nom: "Lettre garage.pdf", octets: PDF },
      stockage,
    );
    expect(recent.ok && ancien.ok && garage.ok).toBe(true);
    docRecentId = recent.ok ? recent.id : "";
    docAncienId = ancien.ok ? ancien.id : "";

    // Phase 3 : un événement et son déclenchement, une opportunité, une échéance
    // avec relance, une demande de pièce, un élément de validation et son ordre.
    const regle = await migrator.regle.create({
      data: {
        code: "test_salarie_lpp",
        libelle: "Salarié → LPP",
        description: "Règle de test",
        typeEvenement: "salarie_entree",
        entiteSourceId: entites.fiduciaire.id,
        entiteCibleId: entites.courtage.id,
        action: "opportunite",
        parametres: {},
      },
    });
    const evenement = await migrator.evenementMetier.create({
      data: {
        type: "salarie_entree",
        clientId,
        entiteSourceId: entites.fiduciaire.id,
        source: "saisie",
        cleExterne: "evt-marie-1",
        donnees: { nombreSalaries: 1, dateEntree: "2026-11-01" },
        survenuLe: new Date("2026-11-01"),
        statutTraitement: "traite",
        traiteLe: new Date("2026-11-01T10:00:00Z"),
      },
    });
    const opportunite = await migrator.opportunite.create({
      data: {
        clientId,
        entiteId: entites.courtage.id,
        service: "prevoyance_lpp",
        titre: "Opportunité LPP Marie",
        statut: "detectee",
        origine: "regle",
        responsableId: uCourtier.id,
      },
    });
    // Offre et sa ligne (FMS lot 5, étape 5.4) : effacées avec l'opportunité.
    await migrator.offre.create({
      data: {
        opportuniteId: opportunite.id,
        entiteId: entites.courtage.id,
        responsableId: uCourtier.id,
        introduction: "Offre pour Marie",
        valableJusqua: new Date("2099-01-01T00:00:00Z"),
        lignes: { create: { ordre: 1, libelle: "Conseil Marie", quantite: 1, prixUnitaire: 100 } },
      },
    });
    const declenchement = await migrator.declenchementRegle.create({
      data: {
        regleId: regle.id,
        evenementId: evenement.id,
        clientId,
        entiteCibleId: entites.courtage.id,
        statut: "cree",
        resultatType: "opportunite",
        resultatId: opportunite.id,
      },
    });
    await migrator.opportunite.update({
      where: { id: opportunite.id },
      data: { declenchementId: declenchement.id },
    });
    await migrator.echeance.create({
      data: {
        clientId,
        entiteId: entites.courtage.id,
        type: "echeance_police",
        libelle: "Police ménage Marie",
        date: new Date("2027-03-31"),
        responsableId: uCourtier.id,
        relances: {
          create: [
            {
              destinataire: "client",
              joursAvant: 30,
              prevueLe: new Date("2027-03-01"),
              canal: "courriel",
            },
            {
              destinataire: "collaborateur",
              joursAvant: 7,
              prevueLe: new Date("2027-03-24"),
              canal: "tache",
            },
          ],
        },
      },
    });
    await migrator.demandePiece.create({
      data: {
        clientId,
        entiteId: entites.courtage.id,
        libelle: "Pièce d'identité Marie",
        categorieAttendue: "correspondance",
        demandeeParId: uCourtier.id,
      },
    });
    const ordre = await migrator.ordreExterne.create({
      data: {
        systeme: "abacus",
        type: "piece_comptable",
        clientId,
        entiteId: entites.fiduciaire.id,
        chargeUtile: { version: 1, client: { nom: "Dupont Marie" }, donnees: { montant: 120 } },
        approuveParId: fiduciaire.id,
        approuveLe: new Date("2026-12-01T09:00:00Z"),
      },
    });
    await migrator.elementValidation.create({
      data: {
        type: "piece_comptable",
        clientId,
        entiteId: entites.fiduciaire.id,
        origine: "manuelle",
        creeParId: fiduciaire.id,
        donnees: { libelle: "Facture Marie", montant: 120 },
        statut: "valide",
        traiteParId: fiduciaire.id,
        traiteLe: new Date("2026-12-01T09:00:00Z"),
        ordreExterneId: ordre.id,
      },
    });
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
    await rm(racine, { recursive: true, force: true });
  });

  it("l'administrateur lit tout le dossier (toutes entités et sensibilités) ; la direction est refusée", async () => {
    const dossier = await chargerDossierClient(dbPour(admin.contexte), clientId);
    expect(dossier?.nom).toBe("Dupont Marie");
    expect(dossier?.activites.map((a) => a.titre)).toEqual(["Appel Marie"]);
    expect(dossier?.taches).toHaveLength(1);
    expect(dossier?.documents.map((d) => d.nom).sort()).toEqual([
      "Décompte AVS 2026.pdf",
      "Lettre 2015.pdf",
    ]);
    expect(dossier?.consentements).toHaveLength(1);
    expect(dossier?.identifiantsExternes).toHaveLength(1);
    expect(dossier?.liensSource).toHaveLength(1);
    // L'affectation saisie, et celle que l'équipe du mandat dérive (lot 1.4).
    expect(dossier?.affectations).toHaveLength(2);
    expect(dossier?.journal.length).toBeGreaterThan(0);
    // La direction n'a pas nlpd.* : l'export est refusé par l'application (avecAutorisation) ; ici,
    // la base ne lui montre pas le document salaire.
    const parDirection = await chargerDossierClient(dbPour(direction.contexte), clientId);
    expect(parDirection?.documents.map((d) => d.nom)).toEqual(["Lettre 2015.pdf"]);
  });

  it("l'export contient toutes les données du client, les fichiers, et rien d'un autre client", async () => {
    const resultat = await exporterClient(
      admin,
      clientId,
      "Demande d'accès du client du 01.12.2026",
      stockage,
    );
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) {
      return;
    }
    expect(resultat.nomFichier).toMatch(/^export-nlpd-Z-000001-\d{4}-\d{2}-\d{2}\.zip$/);
    const entrees = lireZip(resultat.zip);
    const noms = entrees.map((e) => e.nom);
    expect(noms[0]).toBe("client.json");
    expect(noms[1]).toBe("client.pdf");
    expect(noms.filter((n) => n.startsWith("documents/"))).toHaveLength(2);
    expect(noms.some((n) => n.endsWith("Décompte AVS 2026.pdf"))).toBe(true);
    const json = JSON.parse(new TextDecoder().decode(entrees[0]!.contenu)) as {
      motif: string;
      client: Record<string, unknown> & {
        numeroGroupe: string;
        journal: unknown[];
        liensSource: { cible: { numeroGroupe: string } }[];
        mandats: {
          membres: { role: string }[];
          budgets: unknown[];
          honoraires: unknown[];
          alertesBudget: unknown[];
        }[];
        saisiesTemps: unknown[];
      };
      fichiers: { present: boolean }[];
    };
    expect(json.motif).toBe("Demande d'accès du client du 01.12.2026");
    expect(json.client.numeroGroupe).toBe("Z-000001");
    expect(json.fichiers.every((f) => f.present)).toBe(true);
    const texte = JSON.stringify(json);
    expect(texte).toContain("marie.dupont@exemple.test");
    expect(texte).toContain("BK-777");
    expect(texte).toContain("Appel Marie");
    expect(texte).toContain("Rappeler Marie");
    expect(texte).toContain("odile.seulement@exemple.test");
    // Phase 3 : événements, déclenchements, opportunités, échéances, relances, pièces, validation, ordres.
    for (const attendu of [
      "evt-marie-1",
      // FMS lots 1 et 2 : mandat, prestation, équipe, heures.
      "Bouclement nLPD",
      "Bouclement de Marie",
      // FMS lot 3 : budget du mandat.
      "Budget de Marie",
      "FZ-NLPD-0001",
      "Facture du bouclement de Marie",
      "test_salarie_lpp",
      "Opportunité LPP Marie",
      "Police ménage Marie",
      "2027-03-24",
      "Pièce d'identité Marie",
      "Facture Marie",
      '"systeme":"abacus"',
    ]) {
      expect(texte).toContain(attendu);
    }
    // Rien de l'autre client, hormis la cible du lien (numéro, nom), qui est une donnée du client exporté.
    expect(texte).not.toContain("BK-888");
    expect(texte).not.toContain("Note garage");
    expect(texte).not.toContain("Lettre garage");
    expect(texte).not.toContain('Garage Fictif Sàrl","raisonSociale');
    expect(json.client.liensSource[0]?.cible.numeroGroupe).toBe("Z-000002");
    expect(texte).toContain(mandatNumero);
    expect(json.client.mandats[0]?.membres[0]?.role).toBe("responsable");
    expect(json.client.mandats[0]?.budgets).toEqual([
      expect.objectContaining({ annee: 2026, minutes: 1200, montant: "3200" }),
    ]);
    expect(json.client.mandats[0]?.honoraires).toEqual([
      expect.objectContaining({ montant: "1500", numeroFacture: "FZ-NLPD-0001" }),
    ]);
    expect(json.client.mandats[0]?.alertesBudget).toEqual([
      expect.objectContaining({ annee: 2026, seuil: "avertissement", part: "0.85" }),
    ]);
    expect(json.client.saisiesTemps).toEqual([
      expect.objectContaining({ minutes: 90, commentaire: "Bouclement de Marie" }),
    ]);
    expect(new TextDecoder("latin1").decode(entrees[1]!.contenu.subarray(0, 5))).toBe("%PDF-");
    // L'export est journalisé avec le motif.
    const trace = await migrator.journalAudit.findFirst({
      where: { ressource: "nlpd_export", clientId },
    });
    expect(trace?.action).toBe("lecture");
    expect(trace?.utilisateurId).toBe(admin.id);
    expect(trace?.apres).toMatchObject({ motif: "Demande d'accès du client du 01.12.2026" });
  });

  it("l'aperçu conserve le document salaire (10 ans) et efface le reste", async () => {
    await migrator.document.update({
      where: { id: docAncienId },
      data: { createdAt: new Date("2015-03-01") },
    });
    const db = dbPour(admin.contexte);
    const dossier = await chargerDossierClient(db, clientId);
    const plan = await apercuEffacement(db, dossier!, AUJOURDHUI);
    const docs = plan.filter((l) => l.type === "document");
    expect(docs.find((d) => d.id === docRecentId)).toMatchObject({
      decision: "conserve",
      baseLegale: "CO 958f",
    });
    // Correspondance : fin de relation + 12 mois ; la relation n'est pas terminée → conservé un an.
    expect(docs.find((d) => d.id === docAncienId)).toMatchObject({
      decision: "conserve",
      jusquau: new Date("2027-12-09T00:00:00Z"),
    });
    expect(plan.find((l) => l.type === "table" && l.table === "activite")).toMatchObject({
      nombre: 1,
    });
  });

  it("une durée modifiée s'applique immédiatement à l'aperçu", async () => {
    // Correspondance : fin de relation + 0 mois impossible (minimum 1) → on passe la base à la date du document.
    const r = await modifierDuree(admin, {
      categorie: "correspondance",
      dureeMois: 12,
      baseLegale: "nLPD 6",
      pointDepart: "date_document",
    });
    expect(r.ok).toBe(true);
    expect(
      (await chargerDurees(dbPour(admin.contexte))).find((d) => d.categorie === "correspondance")
        ?.pointDepart,
    ).toBe("date_document");
    const db = dbPour(admin.contexte);
    const plan = await apercuEffacement(
      db,
      (await chargerDossierClient(db, clientId))!,
      AUJOURDHUI,
    );
    expect(plan.find((l) => l.type === "document" && l.id === docAncienId)).toMatchObject({
      decision: "efface",
    });
    // La direction ne peut pas modifier une durée (RLS : nlpd.effacer requis).
    await expect(
      modifierDuree(direction, {
        categorie: "salaire",
        dureeMois: 1,
        baseLegale: "x",
        pointDepart: "date_document",
      }),
    ).rejects.toThrow();
  });

  it("l'effacement anonymise, efface, conserve et pseudonymise ; il est partiel avec une tâche de purge", async () => {
    const avant = await migrator.journalAudit.count({ where: { clientId } });
    expect(avant).toBeGreaterThan(5);
    const resultat = await executerEffacement(
      admin,
      { clientId, motif: "Demande écrite du client du 05.12.2026", confirmation: "on" },
      stockage,
      AUJOURDHUI,
    );
    expect(resultat.ok).toBe(true);

    const fiche = await migrator.client.findUniqueOrThrow({
      where: { id: clientId },
      include: { entites: true },
    });
    expect(fiche.nom).toBe("Client effacé Z-000001");
    expect(fiche.statut).toBe("efface");
    expect(fiche.prenom).toBeNull();
    expect(fiche.email).toBeNull();
    expect(fiche.dateNaissance).toBeNull();
    expect(fiche.entites.every((e) => e.statut === "termine" && e.jusqua !== null)).toBe(true);
    expect(await migrator.activite.count({ where: { clientId } })).toBe(0);
    expect(await migrator.consentement.count({ where: { clientId } })).toBe(0);
    expect(await migrator.identifiantExterne.count({ where: { clientId } })).toBe(0);
    expect(await migrator.affectation.count({ where: { clientId } })).toBe(0);
    expect(await migrator.clientLien.count({ where: { clientSourceId: clientId } })).toBe(0);
    // Phase 3 : plus aucune ligne liée au client, la règle elle-même reste.
    expect(await migrator.evenementMetier.count({ where: { clientId } })).toBe(0);
    expect(await migrator.declenchementRegle.count({ where: { clientId } })).toBe(0);
    expect(await migrator.opportunite.count({ where: { clientId } })).toBe(0);
    expect(await migrator.echeance.count({ where: { clientId } })).toBe(0);
    expect(await migrator.relance.count({ where: { echeance: { clientId } } })).toBe(0);
    expect(await migrator.demandePiece.count({ where: { clientId } })).toBe(0);
    expect(await migrator.elementValidation.count({ where: { clientId } })).toBe(0);
    expect(await migrator.ordreExterne.count({ where: { clientId } })).toBe(0);
    // Contacts : liens retirés, contact devenu orphelin effacé, contact partagé conservé.
    expect(await migrator.contactClient.count({ where: { clientId } })).toBe(0);
    expect(await migrator.contact.count({ where: { nom: "Seulement" } })).toBe(0);
    expect(
      await migrator.contactClient.count({
        where: { clientId: autreId, contact: { nom: "Partage" } },
      }),
    ).toBe(1);
    const rapportContacts = await migrator.effacementClient.findFirstOrThrow({
      where: { clientId },
    });
    expect((rapportContacts.rapport as { tables: Record<string, number> }).tables).toMatchObject({
      contact_client: 2,
      contact: 1,
    });
    expect(await migrator.regle.count({ where: { code: "test_salarie_lpp" } })).toBe(1);
    // Mandat effacé ; heures gardées pour le collaborateur, sans le client ni le commentaire.
    expect(await migrator.mandat.count({ where: { clientId } })).toBe(0);
    const heures = await migrator.saisieTemps.findMany({ where: { utilisateurId: fiduciaire.id } });
    expect(heures).toEqual([
      expect.objectContaining({
        minutes: 90,
        clientId: null,
        mandatId: null,
        prestationId: null,
        commentaire: null,
        clientEfface: true,
      }),
    ]);

    // Documents : le salaire est conservé sous un nom neutre, la lettre est supprimée (ligne et fichier).
    const documents = await migrator.document.findMany({ where: { clientId } });
    expect(documents.map((d) => d.id)).toEqual([docRecentId]);
    expect(documents[0]?.nom).toBe("document-conserve-salaire-01");
    expect(documents[0]?.conservationJusqua).not.toBeNull();
    expect(await stockage.lire(documents[0]!.cleStockage)).not.toBeNull();
    const ancien = await migrator.document.findUnique({ where: { id: docAncienId } });
    expect(ancien).toBeNull();
    expect(await stockage.lire(`clients/${clientId}/${docAncienId}`)).toBeNull();

    // Tâche de purge pour l'administrateur (statut partiel), rien d'autre.
    const taches = await migrator.tache.findMany({ where: { clientId } });
    expect(taches).toHaveLength(1);
    expect(taches[0]?.titre).toBe("Purger les documents conservés du client Z-000001");
    expect(taches[0]?.responsableId).toBe(admin.id);
    expect(await migrator.tacheCommentaire.count()).toBe(0);

    // Rapport.
    const effacement = await migrator.effacementClient.findFirstOrThrow({ where: { clientId } });
    expect(effacement.statut).toBe("partiel");
    expect(effacement.executeLe).not.toBeNull();
    expect(effacement.rapport).toMatchObject({
      statut: "partiel",
      tables: {
        activite: 1,
        tache_commentaire: 1,
        tache: 1,
        consentement: 1,
        client_lien: 1,
        identifiant_externe: 1,
        affectation: 2,
        mandat: 1,
        mandat_prestation: 1,
        mandat_membre: 1,
        budget_mandat: 1,
        alerte_budget: 1,
        honoraire: 1,
        saisie_temps: 1,
        controle: 1,
        anomalie: 1,
        demande_client: 1,
        offre: 1,
        offre_ligne: 1,
        evenement_metier: 1,
        declenchement_regle: 1,
        opportunite: 1,
        echeance: 1,
        relance: 2,
        demande_piece: 1,
        element_validation: 1,
        ordre_externe: 1,
      },
    });

    // L'honoraire reste, détaché : ni mandat, ni numéro, ni remarque.
    const [detache] = await migrator.honoraire.findMany({ where: { clientEfface: true } });
    expect(detache).toMatchObject({
      mandatId: null,
      numeroFacture: null,
      remarque: null,
      clientEfface: true,
    });
    expect(detache!.montant.toString()).toBe("1500");
    // Le contrôle reste pour les statistiques, sans tâche ni commentaire.
    expect(await migrator.controle.findMany({ where: { clientEfface: true } })).toMatchObject([
      { tacheId: null, mandatId: null, commentaire: null, resultat: "a_corriger" },
    ]);
    expect(await migrator.demandeClient.count()).toBe(0);
    expect(await migrator.offre.count()).toBe(0);
    expect(await migrator.offreLigne.count()).toBe(0);
    expect(await migrator.anomalie.findMany()).toMatchObject([
      { description: null, gravite: "mineure", statut: "ouverte" },
    ]);

    // Journal : les événements restent, les contenus sont remplacés par leur empreinte.
    const journal = await migrator.journalAudit.findMany({ where: { clientId } });
    expect(journal.length).toBeGreaterThanOrEqual(avant);
    for (const j of journal) {
      for (const champ of [j.avant, j.apres]) {
        if (champ !== null) {
          expect(Object.keys(champ as object)).toEqual(["empreinte"]);
          expect((champ as { empreinte: string }).empreinte).toMatch(/^[0-9a-f]{64}$/);
        }
      }
    }
    expect(JSON.stringify(journal)).not.toContain("marie.dupont");
    expect(journal.some((j) => j.action === "modification" && j.ressource === "client")).toBe(true);

    // L'autre client est intact.
    const autre = await migrator.client.findUniqueOrThrow({
      where: { id: autreId },
      include: { identifiantsExternes: true, documents: true },
    });
    expect(autre.nom).toBe("Garage Fictif Sàrl");
    expect(autre.identifiantsExternes).toHaveLength(1);
    expect(autre.documents).toHaveLength(1);
    expect(await migrator.activite.count({ where: { clientId: autreId } })).toBe(1);
    const journalAutre = await migrator.journalAudit.findFirst({
      where: { clientId: autreId, action: "creation", ressource: "client" },
    });
    expect(Object.keys((journalAutre?.apres ?? {}) as object)).not.toEqual(["empreinte"]);

    // Un second effacement est refusé ; la direction ne peut pas effacer (RLS sur la fonction).
    expect(
      await executerEffacement(
        admin,
        { clientId, motif: "Nouvelle demande du client", confirmation: "on" },
        stockage,
      ),
    ).toEqual({
      ok: false,
      erreur: "Ce client est déjà effacé.",
    });
    await expect(
      dbPour(direction.contexte).$queryRawUnsafe(
        `SELECT app_pseudonymiser_journal_client('${autreId}')`,
      ),
    ).rejects.toThrow(/nlpd\.effacer/);
  });
});
