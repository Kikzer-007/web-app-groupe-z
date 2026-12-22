import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { journaliserEvenement } from "@/lib/audit";
import { acteurDeDepart, estReserveeSuperAdmin } from "@/lib/authz/decider";
import {
  CODES_ROLES_DEPART,
  permissionsDeDepart,
  ROLES_DE_DEPART,
  type CodeRoleDepart,
} from "@/lib/authz/permissions";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS, lot 0, étape 0.2 : rôles en base, plusieurs rôles par utilisateur.
 *
 * Test de non-régression des droits : `droits-reference-2026-12-14.json` est
 * la matrice du code au moment de la bascule (tirée de `main` avant l'étape
 * 0.2). Le code, la migration de reprise et les droits lus en base doivent
 * tous la reproduire exactement.
 */

type Reference = Record<CodeRoleDepart, { entites: EntiteCode[]; permissions: string[] }>;
const REFERENCE = JSON.parse(
  readFileSync(path.join(__dirname, "droits-reference-2026-12-14.json"), "utf8"),
) as Reference;

const systeme: ContexteAcces = { type: "systeme", libelle: "test-roles" };

/**
 * Écarts admis avec la référence :
 * - étape 0.4 : une permission réservée au super-administrateur (`role.gerer`)
 *   ne vient plus d'un rôle ;
 * - permissions ajoutées depuis avec un nouvel écran (elles ne donnaient rien
 *   avant) : `referentiel.gerer` (étape 0.6), module Collaborateurs (étape 0.7),
 *   module Mandats (lot 1, étape 1.1), contacts (lot 1, étape 1.7), exports
 *   (lot 2, étape 2.0), processus (lot 2, étape 2.3), temps (2.5).
 */
const ANNUAIRE = ["collaborateur.consulter", "competence.consulter"];
const EXPORTS_METIER = ["tache.exporter", "echeance.exporter", "opportunite.exporter"];
const METIER = [
  ...ANNUAIRE,
  "contact.gerer",
  ...EXPORTS_METIER,
  "demande.saisir",
  "prospect.gerer",
  "offre.gerer",
];
const MANDATS_FIDUCIAIRE = ["mandat.consulter", "mandat.creer", "mandat.modifier"];
const AJOUTEES_DEPUIS: Partial<Record<CodeRoleDepart, readonly string[]>> = {
  courtier: METIER,
  fiduciaire: [...METIER, ...MANDATS_FIDUCIAIRE, "processus.lancer", "temps.saisir"],
  informaticien: METIER,
  back_office: [...METIER, "mandat.consulter", "client.exporter", "honoraire.saisir"],
  direction: [
    "referentiel.gerer",
    ...METIER,
    "collaborateur.modifier",
    "collaborateur.rh.consulter",
    "collaborateur.rh.modifier",
    "cout_horaire.consulter",
    "cout_horaire.modifier",
    "competence.modifier",
    ...MANDATS_FIDUCIAIRE,
    "mandat.attribuer",
    "mandat.cloturer",
    "client.exporter",
    "collaborateur.exporter",
    "audit.exporter",
    "processus.gerer",
    "processus.lancer",
    "temps.saisir",
    "temps.consulter",
    "temps.valider",
    "temps.verrouiller",
    "temps.exporter",
    // FMS lot 3, étape 3.0.
    "budget.gerer",
    "rentabilite.consulter",
    "finances.exporter",
    "honoraire.saisir",
    "finances.parametrer",
    "cockpit.consulter",
    "cockpit.parametrer",
    "capacite.consulter",
    "capacite.exporter",
    "jour_ferie.gerer",
    "qualite.consulter",
    "qualite.parametrer",
    "qualite.exporter",
    "demande.consulter_tout",
    "demande.parametrer",
    "crm.consulter",
    "crm.parametrer",
  ],
  administrateur: ["referentiel.gerer", ...ANNUAIRE, "audit.exporter", "jour_ferie.gerer"],
};
const attendues = (code: CodeRoleDepart) =>
  [
    ...REFERENCE[code].permissions.filter((p) => !estReserveeSuperAdmin(p)),
    ...(AJOUTEES_DEPUIS[code] ?? []),
  ].sort();

function contexteDe(
  utilisateurId: string,
  droits: { roles: string[]; entites: EntiteCode[]; permissions: string[] },
): ContexteAcces {
  return { type: "utilisateur", utilisateurId, ...droits };
}

async function droitsLus(utilisateurId: string) {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
  );
  return droitsDeFiche(fiche);
}

describe("non-régression des droits (référence du 14.12.2026)", () => {
  it("couvre les six rôles de départ", () => {
    expect(Object.keys(REFERENCE).sort()).toEqual([...CODES_ROLES_DEPART].sort());
  });

  it("les rôles de départ du code reproduisent la référence", () => {
    for (const code of CODES_ROLES_DEPART) {
      expect(permissionsDeDepart(code), code).toEqual(attendues(code));
      expect(acteurDeDepart(code, REFERENCE[code].entites).permissions, code).toEqual(
        attendues(code),
      );
    }
  });

  it("la migration de reprise insère exactement la référence", () => {
    const sql = readFileSync(
      path.join(__dirname, "../../prisma/migrations/20261214170000_roles_en_base/migration.sql"),
      "utf8",
    );
    const bloc = sql.slice(
      sql.indexOf("FROM (VALUES"),
      sql.indexOf(') AS v("role", "permission")'),
    );
    expect(bloc.length).toBeGreaterThan(0);
    const lignes = [...bloc.matchAll(/\('([a-z_]+)', '([a-z_.]+)'\)/g)].map((m) => [m[1]!, m[2]!]);
    const attendu = Object.entries(REFERENCE).flatMap(([role, r]) =>
      r.permissions.map((p) => [role, p]),
    );
    expect(lignes.map((l) => l.join(":")).sort()).toEqual(attendu.map((l) => l.join(":")).sort());
    expect(Object.keys(ROLES_DE_DEPART).length).toBe(6);
  });
});

describe("rôles en base", () => {
  let referentiels: Awaited<ReturnType<typeof insererReferentiels>>;
  const ids: Partial<Record<CodeRoleDepart, string>> = {};
  let multiple: string;
  let enAttente: string;
  let admin: string;

  beforeAll(async () => {
    await viderTables();
    referentiels = await insererReferentiels();
    for (const code of CODES_ROLES_DEPART) {
      const u = await migrator.utilisateur.create({
        data: {
          email: `${code}@roles.test`,
          nom: "Test",
          prenom: code,
          actif: true,
          roles: { create: { roleId: referentiels.roles[code]!.id } },
        },
      });
      ids[code] = u.id;
    }
    admin = ids.administrateur!;
    multiple = (
      await migrator.utilisateur.create({
        data: {
          email: "multiple@roles.test",
          nom: "Test",
          prenom: "Multiple",
          actif: true,
          roles: {
            create: [
              { roleId: referentiels.roles["courtier"]!.id },
              { roleId: referentiels.roles["fiduciaire"]!.id },
            ],
          },
        },
      })
    ).id;
    enAttente = (
      await migrator.utilisateur.create({
        data: { email: "attente@roles.test", nom: "Test", prenom: "Attente", actif: false },
      })
    ).id;
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("chaque rôle de départ chargé de la base donne la référence, entités comprises", async () => {
    for (const code of CODES_ROLES_DEPART) {
      const droits = await droitsLus(ids[code]!);
      expect(droits.roles, code).toEqual([code]);
      expect(droits.permissions, code).toEqual(attendues(code));
      expect(droits.entites, code).toEqual(REFERENCE[code].entites);
    }
  });

  it("plusieurs rôles s'additionnent", async () => {
    const droits = await droitsLus(multiple);
    expect(droits.roles).toEqual(["courtier", "fiduciaire"]);
    expect(droits.entites).toEqual(["courtage", "fiduciaire"]);
    expect(droits.permissions).toEqual(
      [...new Set([...attendues("courtier"), ...attendues("fiduciaire")])].sort(),
    );
    // Vu par RLS : les collègues des deux entités, par l'un ou l'autre rôle.
    const visibles = await dbPour(contexteDe(multiple, droits)).utilisateur.findMany({
      select: { id: true },
    });
    const vus = new Set(visibles.map((v) => v.id));
    expect(vus.has(ids.courtier!)).toBe(true);
    expect(vus.has(ids.fiduciaire!)).toBe(true);
    expect(vus.has(ids.informaticien!)).toBe(false);
  });

  it("un rôle désactivé ne donne plus rien", async () => {
    const role = await migrator.role.create({
      data: {
        code: "temporaire",
        libelle: "Temporaire",
        actif: false,
        permissions: { create: [{ permission: "client.supprimer" }] },
        entites: { create: [{ entiteId: referentiels.entites.informatique.id }] },
      },
    });
    await migrator.utilisateurRole.create({ data: { utilisateurId: multiple, roleId: role.id } });
    const droits = await droitsLus(multiple);
    expect(droits.roles).toEqual(["courtier", "fiduciaire"]);
    expect(droits.permissions).not.toContain("client.supprimer");
    expect(droits.entites).not.toContain("informatique");
    await migrator.utilisateurRole.deleteMany({ where: { roleId: role.id } });
    await migrator.role.delete({ where: { id: role.id } });
  });

  it("un compte en attente n'a aucun droit mais peut écrire au journal", async () => {
    expect(await droitsLus(enAttente)).toEqual({
      roles: [],
      permissions: [],
      entites: [],
      perimetres: {},
      superAdmin: false,
    });
    const ctx = contexteDe(enAttente, { roles: [], entites: [], permissions: [] });
    expect(await dbPour(ctx).client.findMany()).toEqual([]);
    expect(await dbPour(ctx).utilisateur.findMany({ select: { id: true } })).toEqual([
      { id: enAttente },
    ]);
    await expect(
      dbPour(ctx).utilisateurRole.create({
        data: { utilisateurId: enAttente, roleId: referentiels.roles["administrateur"]!.id },
      }),
    ).rejects.toThrow();
    await journaliserEvenement(ctx, { action: "connexion", ressource: "sso" });
    expect(
      await migrator.journalAudit.count({
        where: { utilisateurId: enAttente, action: "connexion" },
      }),
    ).toBe(1);
  });

  it("seul l'administrateur attribue des rôles ; chaque attribution est journalisée", async () => {
    const direction = contexteDe(ids.direction!, await droitsLus(ids.direction!));
    await expect(
      dbPour(direction).utilisateurRole.create({
        data: { utilisateurId: ids.direction!, roleId: referentiels.roles["administrateur"]!.id },
      }),
    ).rejects.toThrow();
    await expect(
      dbPour(direction).rolePermission.create({
        data: { roleId: referentiels.roles["direction"]!.id, permission: "nlpd.effacer" },
      }),
    ).rejects.toThrow();

    const ctxAdmin = contexteDe(admin, await droitsLus(admin));
    const attribution = await dbPour(ctxAdmin).utilisateurRole.create({
      data: {
        utilisateurId: ids.informaticien!,
        roleId: referentiels.roles["back_office"]!.id,
        attribueParId: admin,
        motif: "Remplacement",
      },
    });
    const trace = await migrator.journalAudit.findFirstOrThrow({
      where: { ressource: "utilisateur_role", action: "creation", ressourceId: attribution.id },
    });
    expect(trace.utilisateurId).toBe(admin);
    expect((await droitsLus(ids.informaticien!)).roles).toEqual(["back_office", "informaticien"]);
  });

  it("refuse une permission inconnue du catalogue et un motif vide", async () => {
    await expect(
      migrator.rolePermission.create({
        data: { roleId: referentiels.roles["courtier"]!.id, permission: "inconnue.lire" },
      }),
    ).rejects.toThrow();
    await expect(
      migrator.utilisateurRole.create({
        data: {
          utilisateurId: ids.courtier!,
          roleId: referentiels.roles["direction"]!.id,
          motif: "  ",
        },
      }),
    ).rejects.toThrow();
  });

  it("un rôle encore attribué ne peut pas être supprimé", async () => {
    await expect(
      migrator.role.delete({ where: { id: referentiels.roles["courtier"]!.id } }),
    ).rejects.toThrow();
  });
});
