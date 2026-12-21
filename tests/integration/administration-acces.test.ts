import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 0, étape 0.5 : ce que font les écrans d'administration des accès,
 * vérifié en base (restriction, entité ajoutée, rôles, modules, fermeture des
 * sessions d'un compte désactivé).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-administration-acces" };

type ContexteUtilisateur = Extract<ContexteAcces, { type: "utilisateur" }>;

async function contexteDe(utilisateurId: string): Promise<ContexteUtilisateur> {
  // Comme src/lib/auth/session.ts : les modules désactivés retirent leurs permissions.
  const [fiche, inactifs] = await transactionPour(systeme, (tx) =>
    Promise.all([
      tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
      tx.module.findMany({ where: { actif: false }, select: { code: true } }),
    ]),
  );
  const { roles, entites, permissions, perimetres } = droitsDeFiche(
    fiche,
    inactifs.map((m) => m.code),
  );
  return { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres };
}

describe("écrans d'administration des accès", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  let admin: string;
  let superAdmin: string;
  let courtier: string;

  const creer = async (email: string, roles: string[], options: { superAdmin?: boolean } = {}) =>
    (
      await migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email,
          actif: true,
          superAdmin: options.superAdmin ?? false,
          roles: { create: roles.map((code) => ({ roleId: ref.roles[code]!.id })) },
        },
      })
    ).id;

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    admin = await creer("admin@acces.test", ["administrateur"]);
    superAdmin = await creer("super@acces.test", [], { superAdmin: true });
    courtier = await creer("courtier@acces.test", ["courtier"]);
  });

  afterAll(async () => {
    await migrator.module.updateMany({ data: { actif: true } });
    await viderTables();
    await fermer();
  });

  const db = async (id: string) => dbPour(await contexteDe(id));

  it("une restriction retire la permission du rôle", async () => {
    expect((await contexteDe(courtier)).permissions).toContain("client.ecrire");
    await (
      await db(admin)
    ).permissionUtilisateur.create({
      data: {
        utilisateurId: courtier,
        permission: "client.ecrire",
        effet: "restriction",
        motif: "Essai",
        accordeeParId: admin,
      },
    });
    const apres = await contexteDe(courtier);
    expect(apres.permissions).not.toContain("client.ecrire");
    expect(apres.permissions).toContain("client.lire");
  });

  it("une entité ajoutée s'ajoute à celles des rôles", async () => {
    await (
      await db(admin)
    ).utilisateurEntite.create({
      data: {
        utilisateurId: courtier,
        entiteId: ref.entites.fiduciaire.id,
        motif: "Renfort",
        attribueParId: admin,
      },
    });
    expect((await contexteDe(courtier)).entites).toEqual(
      expect.arrayContaining(["courtage", "fiduciaire"]),
    );
  });

  it("désactiver un compte ferme ses sessions", async () => {
    await migrator.authUser.create({
      data: { id: courtier, name: "Courtier", email: "courtier@acces.test" },
    });
    await migrator.authSession.create({
      data: {
        id: "session-acces-test",
        token: "jeton-acces-test",
        userId: courtier,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    await transactionPour(await contexteDe(admin), async (tx) => {
      await tx.utilisateur.update({ where: { id: courtier }, data: { actif: false } });
      await tx.authSession.deleteMany({ where: { userId: courtier } });
    });
    expect(await migrator.authSession.count({ where: { userId: courtier } })).toBe(0);
    await migrator.utilisateur.update({ where: { id: courtier }, data: { actif: true } });
  });

  describe("rôles et modules", () => {
    it("le super-administrateur crée et modifie un rôle", async () => {
      const base = await db(superAdmin);
      const role = await base.role.create({
        data: {
          code: "assistant_test",
          libelle: "Assistant",
          permissions: { create: [{ permission: "client.lire" }] },
          perimetres: { create: [{ module: "clients", perimetre: "clients_attribues" }] },
        },
      });
      await base.rolePermission.create({ data: { roleId: role.id, permission: "document.lire" } });
      expect(await migrator.rolePermission.count({ where: { roleId: role.id } })).toBe(2);
    });

    it("l'administrateur ne touche pas aux rôles", async () => {
      const base = await db(admin);
      await expect(
        base.role.create({ data: { code: "pirate", libelle: "Pirate" } }),
      ).rejects.toThrow();
      const { count } = await base.role.updateMany({
        where: { code: "courtier" },
        data: { libelle: "Modifié" },
      });
      expect(count).toBe(0);
    });

    it("seul le super-administrateur désactive un module, jamais un module système", async () => {
      const parAdmin = await (
        await db(admin)
      ).module.updateMany({ where: { code: "pipeline" }, data: { actif: false } });
      expect(parAdmin.count).toBe(0);

      const base = await db(superAdmin);
      const parSuper = await base.module.updateMany({
        where: { code: "pipeline" },
        data: { actif: false },
      });
      expect(parSuper.count).toBe(1);
      const systeme = await migrator.module.findFirstOrThrow({ where: { systeme: true } });
      await expect(
        base.module.update({ where: { code: systeme.code }, data: { actif: false } }),
      ).rejects.toThrow();
      await base.module.update({ where: { code: "pipeline" }, data: { actif: true } });
    });

    it("un module désactivé : la base refuse la lecture et l'écriture de ses données (recette § 8.3)", async () => {
      const client = await migrator.client.create({
        data: { numeroGroupe: "Z-000901", type: "societe", nom: "Delta SA" },
      });
      const opportunite = await migrator.opportunite.create({
        data: {
          clientId: client.id,
          entiteId: ref.entites.courtage.id,
          service: "lpp",
          titre: "Opportunité fictive",
          origine: "manuelle",
          responsableId: courtier,
        },
      });
      const modifier = async () =>
        (
          await (
            await db(courtier)
          ).opportunite.updateMany({ where: { id: opportunite.id }, data: { notes: "Suivi" } })
        ).count;
      const lire = async (id: string) =>
        (await db(id)).opportunite.count({ where: { id: opportunite.id } });
      expect(await modifier()).toBe(1);
      expect(await lire(courtier)).toBe(1);

      await (
        await db(superAdmin)
      ).module.update({ where: { code: "pipeline" }, data: { actif: false } });
      expect((await contexteDe(courtier)).permissions).not.toContain("opportunite.gerer");
      expect(await modifier()).toBe(0);
      expect(await lire(courtier)).toBe(0);
      // Restent ouverts : les traitements internes et l'administrateur pour la nLPD
      // (export et effacement de toutes les données d'une personne).
      expect(await dbPour(systeme).opportunite.count({ where: { id: opportunite.id } })).toBe(1);
      expect(await lire(admin)).toBe(1);

      await (
        await db(superAdmin)
      ).module.update({ where: { code: "pipeline" }, data: { actif: true } });
      expect(await modifier()).toBe(1);
      expect(await lire(courtier)).toBe(1);
    });

    it("chaque table de module a sa politique de lecture liée au module", async () => {
      const lignes = await migrator.$queryRaw<{ table: string; condition: string }[]>`
        SELECT tablename AS table, qual AS condition FROM pg_policies
        WHERE schemaname = 'public' AND policyname LIKE '%_module_actif' AND permissive = 'RESTRICTIVE'
          AND cmd = 'SELECT'`;
      const modules = Object.fromEntries(
        lignes.map((l) => [
          l.table,
          [...l.condition.matchAll(/app_module_ouvert\('(\w+)'/g)].map((m) => m[1]),
        ]),
      );
      expect(modules).toMatchObject({
        opportunite: ["pipeline"],
        echeance: ["echeances_pieces"],
        acces: ["acces_en_ligne"],
        tache: ["historique_taches"],
        tache_dependance: ["historique_taches"],
        tache_commentaire: ["historique_taches"],
        // Processus (FMS lot 2, étape 2.3).
        modele_processus: ["historique_taches"],
        modele_etape: ["historique_taches"],
        modele_etape_dependance: ["historique_taches"],
        processus: ["historique_taches"],
        activite: ["historique_taches"],
        cout_horaire: ["collaborateurs"],
        declenchement_regle: ["regles", "evenements"],
        mandat: ["mandats"],
        mandat_prestation: ["mandats"],
        mandat_membre: ["mandats"],
        // Temps (FMS lot 2, étape 2.5).
        saisie_temps: ["temps"],
        // Finances internes (FMS lot 3, étape 3.0).
        budget_mandat: ["finances"],
        honoraire: ["finances"],
        alerte_budget: ["finances"],
        // Qualité (FMS lot 5, étape 5.0).
        checklist_modele: ["qualite"],
        checklist_point: ["qualite"],
        controle: ["qualite"],
        // Anomalies (FMS lot 5, étape 5.1).
        cause_anomalie: ["qualite"],
        anomalie: ["qualite"],
        // Demandes clients (FMS lot 5, étape 5.2).
        categorie_demande: ["demandes"],
        demande_client: ["demandes"],
        origine_prospect: ["prospects"],
        prospect: ["prospects"],
        etape_pipeline: ["pipeline"],
        motif_perte: ["pipeline"],
        offre: ["prospects"],
        offre_ligne: ["prospects"],
      });
      expect(Object.keys(modules)).toHaveLength(49);
      // Le socle reste lisible : clients, journal, administration.
      expect(modules).not.toHaveProperty("client");
      expect(modules).not.toHaveProperty("journal_audit");
    });
  });
});
