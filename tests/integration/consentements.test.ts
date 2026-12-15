import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { genererPdfConsentement } from "@/lib/consentements/pdf";
import {
  chargerPourImpression,
  chargerTextesEnVigueur,
  creerConsentement,
  enregistrerRefus,
  enregistrerSignature,
  revoquerConsentement,
} from "@/lib/consentements/service";
import { empreinteTexte } from "@/lib/consentements/regles";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** Phase 1, étape 5 : consentements papier sous RLS, cycle de vie, PDF. */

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

const CONTENU_V1 = "## Traitement des données\n\nJe consens, version 1.";
const CONTENU_V2 = "## Traitement des données\n\nJe consens, version 2.\n\nAvec un paragraphe.";

describe("consentements", () => {
  let courtier: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let clientId: string;
  let consentementId: string;

  beforeAll(async () => {
    await viderTables();
    const { entites, roles } = await insererReferentiels();
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: role,
          roles: { create: { roleId: roles[role]!.id } },
          actif: true,
        },
      });
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    await migrator.texteConsentement.createMany({
      data: [
        {
          code: "traitement_donnees",
          version: 1,
          titre: "Traitement des données personnelles",
          contenu: CONTENU_V1,
          publieLe: new Date("2026-01-01"),
        },
        {
          code: "communication",
          version: 1,
          titre: "Communications",
          contenu: "## Communications\n\nJ'accepte.",
          publieLe: new Date("2026-01-01"),
        },
      ],
    });
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "personne",
        nom: "Dupont Marie",
        prenom: "Marie",
        nomFamille: "Dupont",
        dateNaissance: new Date("1980-05-04"),
        adresseRue: "Rue Fictive",
        adresseNumero: "12",
        npa: "1000",
        localite: "Lausanne",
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

  it("crée un consentement à signer sur la version en vigueur, avec empreinte et activité", async () => {
    const r = await creerConsentement(courtier, { clientId, code: "traitement_donnees" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    consentementId = r.id;
    const c = await migrator.consentement.findUniqueOrThrow({
      where: { id: r.id },
      include: { texte: true },
    });
    expect(c).toMatchObject({
      statut: "a_signer",
      enregistreParId: courtier.id,
      empreinteTexte: empreinteTexte(CONTENU_V1),
    });
    expect(c.texte.version).toBe(1);
    const activites = await migrator.activite.findMany({ where: { clientId } });
    expect(activites.map((a) => a.titre)).toEqual(["Consentement à signer"]);
  });

  it("refuse un second consentement tant que le premier attend une signature", async () => {
    const r = await creerConsentement(courtier, { clientId, code: "traitement_donnees" });
    expect(r).toMatchObject({ ok: false, erreur: expect.stringContaining("en attente") });
  });

  it("donnée de groupe : la fiduciaire voit le consentement ; sans consentement.gerer, la base refuse l'écriture", async () => {
    // La fiche groupe et ses consentements sont visibles de toutes les entités (docs/decisions.md).
    expect(await dbPour(fiduciaire.contexte).consentement.count()).toBe(1);

    const permissions = courtier.permissions.filter((p) => p !== "consentement.gerer");
    const sansPermission: UtilisateurConnecte = {
      ...courtier,
      permissions,
      contexte: {
        type: "utilisateur",
        utilisateurId: courtier.id,
        roles: ["courtier"],
        entites: ["courtage"],
        permissions,
      },
    };
    await expect(
      enregistrerSignature(sansPermission, {
        clientId,
        consentementId,
        signeLe: new Date("2026-12-01T00:00:00Z"),
      }),
    ).rejects.toThrow();
    expect(
      (await migrator.consentement.findUniqueOrThrow({ where: { id: consentementId } })).statut,
    ).toBe("a_signer");
    await expect(
      creerConsentement(sansPermission, { clientId, code: "communication" }),
    ).rejects.toThrow();
  });

  it("génère un PDF et marque la première impression", async () => {
    const imprimable = await chargerPourImpression(courtier.contexte, clientId, consentementId);
    expect(imprimable).not.toBeNull();
    if (!imprimable) return;
    expect(imprimable.client.nom).toBe("Dupont Marie");
    const pdf = await genererPdfConsentement(imprimable, new Date("2026-12-08T10:00:00Z"));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(1000);
    const c = await migrator.consentement.findUniqueOrThrow({ where: { id: consentementId } });
    expect(c.imprimeLe).not.toBeNull();
  });

  it("refuse la révocation d'un consentement non signé, puis enregistre la signature", async () => {
    const revocation = await revoquerConsentement(courtier, {
      clientId,
      consentementId,
      revoqueLe: new Date("2026-12-02T00:00:00Z"),
      motif: "Trop tôt",
    });
    expect(revocation).toMatchObject({ ok: false, erreur: expect.stringContaining("signé") });

    const r = await enregistrerSignature(courtier, {
      clientId,
      consentementId,
      signeLe: new Date("2026-12-01T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    const c = await migrator.consentement.findUniqueOrThrow({ where: { id: consentementId } });
    expect(c.statut).toBe("signe");
    expect(c.signeLe?.toISOString().slice(0, 10)).toBe("2026-12-01");
    // Signer deux fois est refusé.
    expect(
      await enregistrerSignature(courtier, {
        clientId,
        consentementId,
        signeLe: new Date("2026-12-01T00:00:00Z"),
      }),
    ).toMatchObject({ ok: false });
  });

  it("ne propose plus le texte signé, mais le propose à nouveau quand une version 2 paraît", async () => {
    const dejaSigne = await creerConsentement(courtier, { clientId, code: "traitement_donnees" });
    expect(dejaSigne).toMatchObject({ ok: false, erreur: expect.stringContaining("déjà signée") });

    await migrator.texteConsentement.create({
      data: {
        code: "traitement_donnees",
        version: 2,
        titre: "Traitement des données personnelles",
        contenu: CONTENU_V2,
        publieLe: new Date("2026-12-08"),
      },
    });
    const textes = await chargerTextesEnVigueur(dbPour(courtier.contexte));
    // Tri par code (ordre de l'énumération) puis version décroissante.
    expect(textes.map((t) => [t.code, t.version])).toEqual([
      ["traitement_donnees", 2],
      ["traitement_donnees", 1],
      ["communication", 1],
    ]);
    const v2 = await creerConsentement(courtier, { clientId, code: "traitement_donnees" });
    expect(v2.ok).toBe(true);
    if (!v2.ok) return;
    const c = await migrator.consentement.findUniqueOrThrow({
      where: { id: v2.id },
      include: { texte: true },
    });
    expect(c.texte.version).toBe(2);
    expect(c.empreinteTexte).toBe(empreinteTexte(CONTENU_V2));
    // L'ancien consentement signé reste intact.
    const ancien = await migrator.consentement.findUniqueOrThrow({ where: { id: consentementId } });
    expect(ancien.statut).toBe("signe");

    const refus = await enregistrerRefus(courtier, {
      clientId,
      consentementId: v2.id,
      refuseLe: new Date("2026-12-08T00:00:00Z"),
    });
    expect(refus.ok).toBe(true);
    expect((await migrator.consentement.findUniqueOrThrow({ where: { id: v2.id } })).statut).toBe(
      "refuse",
    );
  });

  it("révoque un consentement signé avec motif, journalisé par trigger", async () => {
    const r = await revoquerConsentement(courtier, {
      clientId,
      consentementId,
      revoqueLe: new Date("2026-12-08T00:00:00Z"),
      motif: "Demande écrite du client",
    });
    expect(r.ok).toBe(true);
    const c = await migrator.consentement.findUniqueOrThrow({ where: { id: consentementId } });
    expect(c).toMatchObject({ statut: "revoque", motifRevocation: "Demande écrite du client" });
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "consentement", ressourceId: consentementId, action: "modification" },
      orderBy: { horodatage: "asc" },
    });
    expect(journal.length).toBeGreaterThanOrEqual(3);
    expect(journal.at(-1)?.utilisateurId).toBe(courtier.id);
    const activites = await migrator.activite.findMany({
      where: { clientId },
      orderBy: { date: "asc" },
    });
    expect(activites.map((a) => a.titre)).toEqual([
      "Consentement à signer",
      "Consentement signé",
      "Consentement à signer",
      "Consentement refusé",
      "Consentement révoqué",
    ]);
  });
});
