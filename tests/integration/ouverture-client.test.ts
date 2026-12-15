import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { ouvrirClient, rechercherDoublons } from "@/lib/clients/ouverture";
import { schemaOuverture, type SaisieOuverture } from "@/lib/clients/schema-ouverture";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** Phase 1, étape 3 : ouverture d'un client et contrôle des doublons, sous RLS. */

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

const societe = (surcharges: Partial<Record<string, unknown>> = {}): SaisieOuverture =>
  schemaOuverture.parse({
    type: "societe",
    raisonSociale: "Boulangerie Fictive SA",
    ide: "CHE-123.456.788",
    email: "info@boulangerie-fictive.test",
    localite: "Lausanne",
    entites: [
      { entite: "courtage", services: ["assurances_choses"] },
      { entite: "fiduciaire", services: ["comptabilite"] },
    ],
    consentement: true,
    ...surcharges,
  });

describe("ouverture d'un client", () => {
  let courtier: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;

  beforeAll(async () => {
    await viderTables();
    const { roles } = await insererReferentiels();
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
    await migrator.texteConsentement.create({
      data: {
        code: "traitement_donnees",
        version: 1,
        titre: "Consentement au traitement des données",
        contenu: "Texte de test.",
        publieLe: new Date("2026-12-08"),
      },
    });
    await migrator.$executeRawUnsafe("SELECT setval('client_numero_groupe_seq', 1, false)");
  });

  it("crée la fiche, ses entités, l'affectation du conseiller pour son entité seulement, le consentement et une activité", async () => {
    const r = await ouvrirClient(courtier, societe());
    expect(r).toMatchObject({ ok: true, numeroGroupe: "Z-000001" });
    if (!r.ok) return;
    const fiche = await migrator.client.findUniqueOrThrow({
      where: { id: r.id },
      include: {
        entites: { include: { entite: true } },
        affectations: { include: { entite: true } },
        consentements: true,
        activites: true,
      },
    });
    expect(fiche).toMatchObject({
      nom: "Boulangerie Fictive SA",
      ide: "CHE-123.456.788",
      statut: "prospect",
      creeParId: courtier.id,
    });
    expect(fiche.entites.map((e) => [e.entite.code, e.statut, e.services]).sort()).toEqual([
      ["courtage", "souhaite", ["assurances_choses"]],
      ["fiduciaire", "souhaite", ["comptabilite"]],
    ]);
    expect(fiche.affectations.map((a) => [a.entite.code, a.role])).toEqual([
      ["courtage", "conseiller_principal"],
    ]);
    expect(fiche.consentements).toHaveLength(1);
    expect(fiche.consentements[0]).toMatchObject({
      statut: "a_signer",
      enregistreParId: courtier.id,
    });
    expect(fiche.consentements[0]?.empreinteTexte).toMatch(/^[0-9a-f]{64}$/);
    expect(fiche.activites.map((a) => a.titre)).toEqual(["Ouverture du client"]);
    expect(fiche.activites[0]?.contenu).toContain("Assurances de choses");
  });

  it("numérote en séquence, même depuis une autre entité", async () => {
    const r = await ouvrirClient(
      fiduciaire,
      societe({
        raisonSociale: "Menuiserie Fictive Sàrl",
        ide: undefined,
        email: "menuiserie@fictive.test",
      }),
    );
    expect(r).toMatchObject({ ok: true, numeroGroupe: "Z-000002" });
  });

  it("détecte l'IDE existant (bloquant) et refuse la création", async () => {
    const doublons = await rechercherDoublons(courtier.contexte, {
      type: "societe",
      ide: "che123456788",
    });
    expect(doublons).toHaveLength(1);
    expect(doublons[0]).toMatchObject({
      numeroGroupe: "Z-000001",
      raisons: ["ide"],
      bloquant: true,
    });
    const r = await ouvrirClient(
      courtier,
      societe({ raisonSociale: "Autre Nom SA", email: undefined }),
    );
    expect(r).toMatchObject({ ok: false, erreur: expect.stringContaining("IDE") });
    expect(await migrator.client.count()).toBe(2);
  });

  it("signale la raison sociale proche et l'e-mail identique ; exige un motif, puis journalise", async () => {
    const saisie = societe({ raisonSociale: "Boulangerie Fictive S.A.", ide: undefined });
    const doublons = await rechercherDoublons(courtier.contexte, {
      type: "societe",
      raisonSociale: saisie.type === "societe" ? saisie.raisonSociale : "",
      email: saisie.email,
    });
    expect(doublons[0]).toMatchObject({
      numeroGroupe: "Z-000001",
      raisons: expect.arrayContaining(["email", "raison_sociale"]),
      bloquant: false,
    });

    const sansMotif = await ouvrirClient(courtier, saisie);
    expect(sansMotif).toMatchObject({ ok: false, erreur: expect.stringContaining("motif") });

    const avecMotif = await ouvrirClient(courtier, {
      ...saisie,
      motifDoublon: "Deuxième société du même groupe, succursale de Vevey",
    });
    expect(avecMotif).toMatchObject({ ok: true, numeroGroupe: "Z-000003" });
    if (!avecMotif.ok) return;
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "client_doublon_assume", clientId: avecMotif.id },
    });
    expect(journal).toHaveLength(1);
    expect(journal[0]?.utilisateurId).toBe(courtier.id);
    expect(journal[0]?.apres).toMatchObject({ motif: expect.stringContaining("succursale") });
  });

  it("personne : même nom (sans accents) et même date de naissance", async () => {
    const personne = schemaOuverture.parse({
      type: "personne",
      prenom: "Jérôme",
      nomFamille: "Müller",
      dateNaissance: "1980-02-29",
      entites: [{ entite: "courtage", services: [] }],
      consentement: true,
    });
    expect(await ouvrirClient(courtier, personne)).toMatchObject({ ok: true });
    const doublons = await rechercherDoublons(courtier.contexte, {
      type: "personne",
      nomFamille: "MULLER",
      dateNaissance: "1980-02-29",
    });
    expect(doublons).toHaveLength(1);
    expect(doublons[0]?.raisons).toEqual(["nom_date_naissance"]);
  });
});

describe("modification d'un client", () => {
  it("ignore la fiche elle-même dans le contrôle des doublons, mais pas les autres", async () => {
    const { modifierClient } = await import("@/lib/clients/ouverture");
    const { schemaModification } = await import("@/lib/clients/schema-ouverture");
    const premiere = await migrator.client.findUniqueOrThrow({
      where: { numeroGroupe: "Z-000001" },
    });
    const utilisateur = await migrator.utilisateur.findUniqueOrThrow({
      where: { email: "courtier@test.local" },
    });
    const courtier = connecte(utilisateur, "courtier", ["courtage"]);

    const memeIde = schemaModification.parse({
      type: "societe",
      raisonSociale: "Boulangerie Fictive SA",
      ide: "CHE-123.456.788",
      email: "info@boulangerie-fictive.test",
      localite: "Vevey",
    });
    // La fiche Z-000003 (même e-mail, raison sociale proche) reste signalée : motif exigé.
    const sansMotif = await modifierClient(courtier, premiere.id, memeIde);
    expect(sansMotif).toMatchObject({ ok: false, erreur: expect.stringContaining("motif") });
    if (!sansMotif.ok) expect(sansMotif.doublons.map((d) => d.numeroGroupe)).toEqual(["Z-000003"]);
    const r = await modifierClient(courtier, premiere.id, {
      ...memeIde,
      motifDoublon: "Siège et succursale partagent le secrétariat",
    });
    expect(r).toMatchObject({ ok: true, numeroGroupe: "Z-000001" });
    expect((await migrator.client.findUniqueOrThrow({ where: { id: premiere.id } })).localite).toBe(
      "Vevey",
    );

    const autre = await migrator.client.findUniqueOrThrow({ where: { numeroGroupe: "Z-000002" } });
    const conflit = await modifierClient(courtier, autre.id, memeIde);
    expect(conflit).toMatchObject({ ok: false, erreur: expect.stringContaining("IDE") });
  });

  it("refuse de changer le type et une fiche inconnue", async () => {
    const { modifierClient } = await import("@/lib/clients/ouverture");
    const { schemaModification } = await import("@/lib/clients/schema-ouverture");
    const premiere = await migrator.client.findUniqueOrThrow({
      where: { numeroGroupe: "Z-000001" },
    });
    const utilisateur = await migrator.utilisateur.findUniqueOrThrow({
      where: { email: "courtier@test.local" },
    });
    const courtier = connecte(utilisateur, "courtier", ["courtage"]);
    const personne = schemaModification.parse({ type: "personne", prenom: "A", nomFamille: "B" });
    expect(await modifierClient(courtier, premiere.id, personne)).toMatchObject({
      ok: false,
      erreur: expect.stringContaining("type"),
    });
    expect(
      await modifierClient(courtier, "0193b7c0-0000-7000-8000-000000000009", personne),
    ).toMatchObject({
      ok: false,
      erreur: "Client introuvable.",
    });
  });
});

afterAll(async () => {
  await prismaBase.$disconnect();
  await fermer();
});
