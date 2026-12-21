import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import { ouvrirClient } from "@/lib/clients/ouverture";
import { schemaOuverture } from "@/lib/clients/schema-ouverture";
import { transactionPour } from "@/lib/db";
import {
  lireFiltresProspects,
  schemaOpportuniteProspect,
  schemaProspect,
} from "@/lib/prospects/regles";
import {
  changerSuiteProspect,
  chargerProspects,
  creerOpportuniteProspect,
  effacerProspect,
  enregistrerProspect,
  purgerProspects,
} from "@/lib/prospects/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 5, étape 5.3 : prospects. Qui voit quoi est en base (RLS) ; une
 * opportunité de prospect ne se signe pas, on ouvre le client ; la conversion
 * reprend le numéro réservé et déplace les opportunités ; le statut du client
 * se déduit de ses services ; reprise, purge à 24 mois et effacement.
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

const tous = lireFiltresProspects({ vue: "tous", etat: "tous" });

describe("prospects", () => {
  let courtier: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let direction: UtilisateurConnecte;
  let admin: UtilisateurConnecte;
  let origine: string;
  let prospectCourtage: string;

  const visibles = async (qui: UtilisateurConnecte) =>
    (await transactionPour(qui.contexte, (tx) => chargerProspects(tx, qui.id, tous, 500)))
      .map((p) => p.nom)
      .sort();

  const saisie = (surcharges: Record<string, unknown> = {}) =>
    schemaProspect.parse({ type: "societe", origineId: origine, ...surcharges });

  beforeAll(async () => {
    await viderTables();
    await migrator.$executeRawUnsafe("DELETE FROM prospect");
    const { roles } = await insererReferentiels();
    const creer = async (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: role,
          roles: { create: { roleId: roles[role]!.id } },
          actif: true,
        },
      });
    courtier = connecte(await creer("courtier@prospects.test", "courtier"), "courtier", [
      "courtage",
    ]);
    fiduciaire = connecte(await creer("fiduciaire@prospects.test", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    direction = connecte(await creer("direction@prospects.test", "direction"), "direction", [
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
    admin = connecte(await creer("admin@prospects.test", "administrateur"), "administrateur", []);
    origine = (await migrator.origineProspect.findUniqueOrThrow({ where: { code: "salon" } })).id;
    await migrator.texteConsentement.create({
      data: {
        code: "traitement_donnees",
        version: 1,
        titre: "Consentement au traitement des données",
        contenu: "Texte de test.",
        publieLe: new Date("2026-12-08"),
      },
    });
    await migrator.$executeRawUnsafe("SELECT setval('client_numero_groupe_seq', 500, false)");
  });

  afterAll(async () => {
    await migrator.module.update({ where: { code: "prospects" }, data: { actif: true } });
    await fermer();
  });

  it("crée un prospect : nom calculé, créateur et responsable posés", async () => {
    const r = await enregistrerProspect(
      courtier,
      saisie({
        raisonSociale: "  Menuiserie Fictive Sàrl ",
        entite: "courtage",
        email: "INFO@Menuiserie.TEST",
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    prospectCourtage = r.id;
    const p = await migrator.prospect.findUniqueOrThrow({ where: { id: r.id } });
    expect(p).toMatchObject({
      nom: "Menuiserie Fictive Sàrl",
      email: "info@menuiserie.test",
      statut: "nouveau",
      creeParId: courtier.id,
      responsableId: courtier.id,
      numeroReserve: null,
    });
  });

  it("refuse une entité qui n'est pas la sienne", async () => {
    const r = await enregistrerProspect(
      courtier,
      saisie({ raisonSociale: "Autre Fictive SA", entite: "fiduciaire" }),
    );
    expect(r.ok).toBe(false);
  });

  it("chacun voit les prospects de ses entités ; la direction voit tout", async () => {
    await enregistrerProspect(
      fiduciaire,
      saisie({ type: "personne", prenom: "Eva", nomFamille: "Fictive", entite: "fiduciaire" }),
    );
    expect(await visibles(courtier)).toEqual(["Menuiserie Fictive Sàrl"]);
    expect(await visibles(fiduciaire)).toEqual(["Eva Fictive"]);
    expect(await visibles(direction)).toEqual(["Eva Fictive", "Menuiserie Fictive Sàrl"]);
  });

  it("module fermé : plus rien n'est visible", async () => {
    await migrator.module.update({ where: { code: "prospects" }, data: { actif: false } });
    try {
      expect(await visibles(courtier)).toEqual([]);
    } finally {
      await migrator.module.update({ where: { code: "prospects" }, data: { actif: true } });
    }
  });

  it("une opportunité passe le prospect « en contact » et ne se signe pas", async () => {
    const r = await creerOpportuniteProspect(
      courtier,
      schemaOpportuniteProspect.parse({
        prospectId: prospectCourtage,
        service: "courtage:assurances_choses",
        titre: "Assurance de l'atelier",
        montantEstime: "1200",
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(
      (await migrator.prospect.findUniqueOrThrow({ where: { id: prospectCourtage } })).statut,
    ).toBe("en_contact");
    await expect(
      transactionPour(courtier.contexte, (tx) =>
        tx.opportunite.update({ where: { id: r.id }, data: { statut: "signee" } }),
      ),
    ).rejects.toThrow(/Ouvrez d'abord le client/);
  });

  it("sans suite puis reprise du contact", async () => {
    expect((await changerSuiteProspect(courtier, prospectCourtage, "Budget reporté")).ok).toBe(
      true,
    );
    const sansSuite = await migrator.prospect.findUniqueOrThrow({
      where: { id: prospectCourtage },
    });
    expect(sansSuite).toMatchObject({ statut: "sans_suite", motifSansSuite: "Budget reporté" });
    expect((await changerSuiteProspect(courtier, prospectCourtage, null)).ok).toBe(true);
    const repris = await migrator.prospect.findUniqueOrThrow({ where: { id: prospectCourtage } });
    expect(repris).toMatchObject({ statut: "en_contact", motifSansSuite: null });
  });

  it("l'ouverture du client convertit le prospect et lui passe ses opportunités", async () => {
    const r = await ouvrirClient(
      courtier,
      schemaOuverture.parse({
        type: "societe",
        raisonSociale: "Menuiserie Fictive Sàrl",
        localite: "Morges",
        entites: [{ entite: "courtage", services: ["assurances_choses"] }],
        consentement: true,
        prospectId: prospectCourtage,
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = await migrator.prospect.findUniqueOrThrow({ where: { id: prospectCourtage } });
    expect(p).toMatchObject({ statut: "converti", clientId: r.id });
    expect(p.convertiLe).not.toBeNull();
    const opportunites = await migrator.opportunite.findMany({ where: { clientId: r.id } });
    expect(opportunites.map((o) => [o.titre, o.prospectId])).toEqual([
      ["Assurance de l'atelier", null],
    ]);
    // Un prospect converti le reste.
    await expect(
      migrator.prospect.update({ where: { id: prospectCourtage }, data: { statut: "en_contact" } }),
    ).rejects.toThrow(/converti le reste/);
  });

  it("le statut du client se déduit de ses services", async () => {
    const client = await migrator.client.create({
      data: { numeroGroupe: "Z-000901", type: "societe", nom: "Statut Fictif SA", statut: "actif" },
    });
    const statut = async () =>
      (await migrator.client.findUniqueOrThrow({ where: { id: client.id } })).statut;
    expect(await statut()).toBe("prospect");
    const entite = await migrator.entite.findUniqueOrThrow({ where: { code: "courtage" } });
    const ce = await migrator.clientEntite.create({
      data: { clientId: client.id, entiteId: entite.id, statut: "actif", services: [] },
    });
    expect(await statut()).toBe("actif");
    await migrator.clientEntite.update({ where: { id: ce.id }, data: { statut: "termine" } });
    expect(await statut()).toBe("inactif");
  });

  it("reprend une fiche « prospect » vide : numéro réservé, réutilisé à l'ouverture", async () => {
    const entite = await migrator.entite.findUniqueOrThrow({ where: { code: "courtage" } });
    const fiche = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000902",
        type: "personne",
        prenom: "Paul",
        nomFamille: "Repris",
        nom: "Paul Repris",
        creeParId: courtier.id,
        entites: { create: { entiteId: entite.id, statut: "souhaite", services: [] } },
      },
    });
    await migrator.$queryRaw`SELECT app_reprendre_prospects()::text AS fait`;
    expect(await migrator.client.findUnique({ where: { id: fiche.id } })).toBeNull();
    const repris = await migrator.prospect.findUniqueOrThrow({
      where: { numeroReserve: "Z-000902" },
    });
    expect(repris).toMatchObject({ nom: "Paul Repris", entiteId: entite.id });
    // Idempotente.
    await migrator.$queryRaw`SELECT app_reprendre_prospects()::text AS fait`;
    expect(await migrator.prospect.count({ where: { numeroReserve: "Z-000902" } })).toBe(1);
    const r = await ouvrirClient(
      courtier,
      schemaOuverture.parse({
        type: "personne",
        prenom: "Paul",
        nomFamille: "Repris",
        entites: [{ entite: "courtage", services: [] }],
        consentement: true,
        motifDoublon: "Essai",
        prospectId: repris.id,
      }),
    );
    expect(r).toMatchObject({ ok: true, numeroGroupe: "Z-000902" });
  });

  it("efface sur demande nLPD, contenu du journal compris ; refuse un converti", async () => {
    const r = await enregistrerProspect(
      fiduciaire,
      saisie({ raisonSociale: "Effaçable Fictive SA", entite: "fiduciaire" }),
    );
    if (!r.ok) throw new Error(r.erreur);
    expect((await effacerProspect(fiduciaire, r.id)).ok).toBe(false);
    expect((await effacerProspect(admin, r.id)).ok).toBe(true);
    expect(await migrator.prospect.findUnique({ where: { id: r.id } })).toBeNull();
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "prospect", ressourceId: r.id },
    });
    expect(journal.length).toBeGreaterThan(0);
    expect(JSON.stringify(journal)).not.toContain("Effaçable");
    expect((await effacerProspect(admin, prospectCourtage)).ok).toBe(false);
  });

  it("la tâche de conservation efface les prospects inactifs depuis 24 mois", async () => {
    const entite = await migrator.entite.findUniqueOrThrow({ where: { code: "fiduciaire" } });
    const vieux = await migrator.prospect.create({
      data: {
        type: "societe",
        raisonSociale: "Ancien Fictif SA",
        nom: "",
        entiteId: entite.id,
        responsableId: fiduciaire.id,
        derniereActiviteLe: new Date(Date.now() - 25 * 31 * 86_400_000),
      },
    });
    const { prospects } = await purgerProspects();
    expect(prospects).toBe(1);
    expect(await migrator.prospect.findUnique({ where: { id: vieux.id } })).toBeNull();
    expect(await visibles(fiduciaire)).toEqual(["Eva Fictive"]);
  });
});
