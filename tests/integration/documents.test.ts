import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import type { Permission } from "@/lib/authz/permissions";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { cleStockage } from "@/lib/documents/regles";
import {
  chargerConsentementsSansScan,
  chargerDocumentPourLecture,
  chargerDocumentsClient,
  deposerDocument,
  supprimerDocument,
} from "@/lib/documents/service";
import { creerStockageLocal } from "@/lib/documents/stockage/local";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 1, étape 7 : documents sous RLS. Un document « salaire » de la
 * fiduciaire n'est visible que par un collaborateur de la fiduciaire qui
 * détient `sensibilite.salaire.lire` ; la base refuse la lecture dès que la
 * permission manque dans `app.permissions`, quel que soit le rôle.
 */

function connecte(
  u: { id: string; email: string },
  role: CodeRoleDepart,
  entites: EntiteCode[],
  supplementaires: Permission[] = [],
): UtilisateurConnecte {
  const permissions = permissionsEffectives({
    actif: true,
    role,
    entites,
    permissionsSupplementaires: supplementaires,
  });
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
    permissionsSupplementaires: supplementaires,
    sessionId: "session-test",
    contexte: { type: "utilisateur", utilisateurId: u.id, roles: [role], entites, permissions },
  };
}

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");

describe("documents", () => {
  let racine: string;
  let stockage: ReturnType<typeof creerStockageLocal>;
  let fiduciaire: UtilisateurConnecte;
  let fiduciaire2: UtilisateurConnecte;
  let courtier: UtilisateurConnecte;
  let direction: UtilisateurConnecte;
  let directionAvecSalaire: UtilisateurConnecte;
  let backOffice: UtilisateurConnecte;
  let clientId: string;
  let autreClientId: string;
  let documentSalaireId: string;

  beforeAll(async () => {
    racine = await mkdtemp(path.join(tmpdir(), "groupez-docs-int-"));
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
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    fiduciaire2 = connecte(await creer("fiduciaire2@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    const dir = await creer("direction@test.local", "direction");
    direction = connecte(dir, "direction", ["courtage", "fiduciaire", "informatique"]);
    directionAvecSalaire = connecte(
      dir,
      "direction",
      ["courtage", "fiduciaire", "informatique"],
      ["sensibilite.salaire.lire"],
    );
    backOffice = connecte(await creer("backoffice@test.local", "back_office"), "back_office", [
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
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
    const autre = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000002",
        type: "societe",
        nom: "Garage Fictif Sàrl",
        statut: "actif",
        entites: { create: [{ entiteId: entites.fiduciaire.id, statut: "actif" }] },
      },
    });
    autreClientId = autre.id;
    await migrator.texteConsentement.create({
      data: {
        code: "traitement_donnees",
        version: 1,
        titre: "Traitement des données personnelles",
        contenu: "## Texte\n\nJe consens.",
        publieLe: new Date("2026-01-01"),
      },
    });
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
    await rm(racine, { recursive: true, force: true });
  });

  it("la fiduciaire dépose un document salaire : fichier sous clé opaque, ligne journalisée", async () => {
    const resultat = await deposerDocument(
      fiduciaire,
      {
        clientId,
        categorie: "salaire",
        sensibilite: "salaire",
        entite: "fiduciaire",
        consentementId: undefined,
      },
      { nom: "Décompte AVS 2026.pdf", octets: PDF },
      stockage,
    );
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) {
      return;
    }
    documentSalaireId = resultat.id;
    const ligne = await migrator.document.findUniqueOrThrow({ where: { id: resultat.id } });
    expect(ligne.cleStockage).toBe(cleStockage(clientId, resultat.id));
    expect(ligne.nom).toBe("Décompte AVS 2026.pdf");
    expect(ligne.mimeType).toBe("application/pdf");
    expect(ligne.taille).toBe(PDF.byteLength);
    expect(ligne.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await stockage.lire(ligne.cleStockage)).not.toBeNull();
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "document", ressourceId: resultat.id },
    });
    expect(journal.map((j) => j.action)).toEqual(["creation"]);
    expect(journal[0]?.clientId).toBe(clientId);
    expect(journal[0]?.utilisateurId).toBe(fiduciaire.id);
  });

  it("un second fiduciaire le voit ; un courtier, la direction et le back-office ne le voient pas", async () => {
    const vus = await chargerDocumentsClient(dbPour(fiduciaire2.contexte), clientId);
    expect(vus.map((d) => d.id)).toEqual([documentSalaireId]);
    expect(vus[0]?.deposePar).toEqual({ prenom: "fiduciaire", nom: "Test" });

    for (const u of [courtier, direction, backOffice]) {
      expect(await chargerDocumentsClient(dbPour(u.contexte), clientId)).toEqual([]);
      expect(await chargerDocumentPourLecture(dbPour(u.contexte), documentSalaireId)).toBeNull();
    }
    // La direction le voit si (et seulement si) elle reçoit la permission individuelle.
    const parDirection = await chargerDocumentPourLecture(
      dbPour(directionAvecSalaire.contexte),
      documentSalaireId,
    );
    expect(parDirection?.id).toBe(documentSalaireId);
  });

  it("la base refuse la lecture dès que sensibilite.salaire.lire manque dans app.permissions", async () => {
    const sansPermission = {
      ...fiduciaire.contexte,
      permissions: fiduciaire.permissions.filter((p) => p !== "sensibilite.salaire.lire"),
    };
    expect(await dbPour(sansPermission).document.count({ where: { clientId } })).toBe(0);
    // Une liste d'entités forgée ne suffit pas non plus sans la permission.
    const courtierForge = {
      ...courtier.contexte,
      entites: ["courtage", "fiduciaire"] as EntiteCode[],
    };
    expect(await dbPour(courtierForge).document.count({ where: { clientId } })).toBe(0);
  });

  it("refuse le dépôt hors de ses entités, sans la permission de sensibilité, ou d'un type interdit", async () => {
    const horsEntite = await deposerDocument(
      courtier,
      { clientId, categorie: "correspondance", sensibilite: "normale", entite: "fiduciaire" },
      { nom: "lettre.pdf", octets: PDF },
      stockage,
    );
    expect(horsEntite).toEqual({ ok: false, erreur: "Vous n'avez pas accès à cette entité." });

    const sansPermission = await deposerDocument(
      courtier,
      { clientId, categorie: "salaire", sensibilite: "salaire", entite: undefined },
      { nom: "salaire.pdf", octets: PDF },
      stockage,
    );
    expect(sansPermission.ok).toBe(false);
    expect(!sansPermission.ok && sansPermission.erreur).toMatch(/Salaire/);

    const typeInterdit = await deposerDocument(
      courtier,
      { clientId, categorie: "correspondance", sensibilite: "normale", entite: undefined },
      { nom: "script.html", octets: new TextEncoder().encode("<script>") },
      stockage,
    );
    expect(typeInterdit.ok).toBe(false);
    expect(!typeInterdit.ok && typeInterdit.erreur).toMatch(/Type de fichier refusé/);

    // La fiche étant une donnée groupe, un document groupe peut être déposé sur tout client visible
    // (ici Z-000002, sans relation avec le courtage) : c'est voulu (docs/decisions.md, étape 4).

    // Rien n'a été écrit dans le stockage pour ces refus : seul le document salaire existe.
    expect(await migrator.document.count({ where: { clientId } })).toBe(1);
  });

  it("un document groupe de sensibilité normale est visible par toutes les entités", async () => {
    const resultat = await deposerDocument(
      courtier,
      { clientId, categorie: "correspondance", sensibilite: "normale", entite: undefined },
      { nom: "Courrier.pdf", octets: PDF },
      stockage,
    );
    expect(resultat.ok).toBe(true);
    for (const u of [fiduciaire, direction, backOffice, courtier]) {
      const noms = (await chargerDocumentsClient(dbPour(u.contexte), clientId)).map((d) => d.nom);
      expect(noms).toContain("Courrier.pdf");
    }
    // Le courtier (autre entité) n'est pas visible pour la fiduciaire : nom neutre côté écran.
    const vuParFiduciaire = (
      await chargerDocumentsClient(dbPour(fiduciaire.contexte), clientId)
    ).find((d) => d.nom === "Courrier.pdf");
    expect(vuParFiduciaire?.deposePar).toBeNull();
  });

  it("rattache le scan d'un consentement signé, une seule fois", async () => {
    const consentement = await migrator.consentement.create({
      data: {
        clientId,
        texteId: (await migrator.texteConsentement.findFirstOrThrow()).id,
        statut: "signe",
        empreinteTexte: "x".repeat(64),
        signeLe: new Date("2026-12-01"),
      },
    });
    const avant = await chargerConsentementsSansScan(dbPour(courtier.contexte), clientId);
    expect(avant.map((c) => c.id)).toEqual([consentement.id]);

    const mauvaiseCategorie = await deposerDocument(
      courtier,
      {
        clientId,
        categorie: "consentement",
        sensibilite: "normale",
        entite: undefined,
        consentementId: autreClientId,
      },
      { nom: "scan.pdf", octets: PDF },
      stockage,
    );
    expect(mauvaiseCategorie).toEqual({ ok: false, erreur: "Consentement introuvable." });

    const scan = await deposerDocument(
      courtier,
      {
        clientId,
        categorie: "consentement",
        sensibilite: "normale",
        entite: undefined,
        consentementId: consentement.id,
      },
      { nom: "scan.pdf", octets: PDF },
      stockage,
    );
    expect(scan.ok).toBe(true);
    const lie = await migrator.consentement.findUniqueOrThrow({ where: { id: consentement.id } });
    expect(lie.documentId).toBe(scan.ok ? scan.id : null);
    expect(await chargerConsentementsSansScan(dbPour(courtier.contexte), clientId)).toEqual([]);

    const second = await deposerDocument(
      courtier,
      {
        clientId,
        categorie: "consentement",
        sensibilite: "normale",
        entite: undefined,
        consentementId: consentement.id,
      },
      { nom: "scan2.pdf", octets: PDF },
      stockage,
    );
    expect(second).toEqual({ ok: false, erreur: "Ce consentement a déjà un scan rattaché." });
  });

  it("la suppression est logique, réservée à document.supprimer côté application, et détache le scan", async () => {
    const scan = await migrator.document.findFirstOrThrow({ where: { categorie: "consentement" } });
    // Le courtier n'a pas document.supprimer : l'action le refuse avant le service ; ici, la base
    // laisserait passer l'UPDATE (document.ecrire) : on vérifie donc le service avec un back-office.
    const resultat = await supprimerDocument(backOffice, { clientId, documentId: scan.id });
    expect(resultat.ok).toBe(true);
    const apres = await migrator.document.findUniqueOrThrow({ where: { id: scan.id } });
    expect(apres.supprimeLe).not.toBeNull();
    expect(await stockage.lire(apres.cleStockage)).not.toBeNull(); // purge différée (nLPD)
    expect((await migrator.consentement.findFirstOrThrow()).documentId).toBeNull();
    const noms = (await chargerDocumentsClient(dbPour(courtier.contexte), clientId)).map(
      (d) => d.nom,
    );
    expect(noms).not.toContain("scan.pdf");
    expect(await chargerDocumentPourLecture(dbPour(courtier.contexte), scan.id)).toBeNull();

    // Le document salaire n'est pas visible du back-office : suppression impossible.
    const invisible = await supprimerDocument(backOffice, {
      clientId,
      documentId: documentSalaireId,
    });
    expect(invisible).toEqual({ ok: false, erreur: "Document introuvable." });
  });
});
