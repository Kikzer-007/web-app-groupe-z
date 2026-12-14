import { describe, expect, it } from "vitest";
import {
  ACTIONS_PERMISSION,
  CATALOGUE_PERMISSIONS,
  CODES_MODULES,
  catalogueAJour,
  ecartCatalogue,
  MODULES,
  permissionsDuModule,
  sqlCatalogue,
  type LigneModule,
  type LignePermission,
} from "@/lib/authz/catalogue";
import {
  LIBELLES_PERMISSIONS,
  ROLES_DE_DEPART,
  PERMISSIONS,
  PERMISSIONS_INDIVIDUELLES,
  estPermission,
} from "@/lib/authz/permissions";

const codesPermissions = Object.keys(CATALOGUE_PERMISSIONS);

function miroir(): { modules: LigneModule[]; permissions: LignePermission[] } {
  return {
    modules: CODES_MODULES.map((code) => ({ code, ...MODULES[code] })),
    permissions: PERMISSIONS.map((code) => ({ code, ...CATALOGUE_PERMISSIONS[code] })),
  };
}

describe("catalogue des modules et permissions", () => {
  it("range chaque permission dans un module connu, avec une action connue", () => {
    for (const code of codesPermissions) {
      const d = CATALOGUE_PERMISSIONS[code as keyof typeof CATALOGUE_PERMISSIONS];
      expect(CODES_MODULES, code).toContain(d.module);
      expect(ACTIONS_PERMISSION, code).toContain(d.action);
      expect(d.libelle.trim().length, code).toBeGreaterThan(0);
    }
  });

  it("donne au moins une permission à chaque module", () => {
    for (const m of CODES_MODULES) {
      expect(permissionsDuModule(m).length, m).toBeGreaterThan(0);
    }
  });

  it("respecte les formats imposés par la base", () => {
    for (const m of CODES_MODULES) {
      expect(m).toMatch(/^[a-z][a-z_]{1,39}$/);
    }
    for (const p of codesPermissions) {
      expect(p).toMatch(/^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/);
    }
  });

  it("garde l'administration comme seul module système", () => {
    expect(CODES_MODULES.filter((m) => MODULES[m].systeme)).toEqual(["administration"]);
  });

  it("reste la seule source des listes existantes", () => {
    expect([...PERMISSIONS].sort()).toEqual([...codesPermissions].sort());
    expect(Object.keys(LIBELLES_PERMISSIONS).sort()).toEqual([...codesPermissions].sort());
    expect(PERMISSIONS_INDIVIDUELLES).not.toContain("nlpd.exporter");
    expect(PERMISSIONS_INDIVIDUELLES).not.toContain("nlpd.effacer");
    expect(PERMISSIONS_INDIVIDUELLES).toHaveLength(codesPermissions.length - 2);
    expect(estPermission("client.lire")).toBe(true);
    expect(estPermission("toString")).toBe(false);
    expect(estPermission("inconnue.lire")).toBe(false);
  });

  it("couvre toutes les permissions de la matrice des rôles", () => {
    for (const permissions of Object.values(ROLES_DE_DEPART)) {
      for (const p of permissions) {
        expect(codesPermissions, p).toContain(p);
      }
    }
  });
});

describe("miroir en base", () => {
  it("ne signale aucun écart quand la base reflète le code", () => {
    expect(catalogueAJour(ecartCatalogue(miroir()))).toBe(true);
  });

  it("signale les lignes manquantes, différentes et obsolètes", () => {
    const base = miroir();
    base.modules = base.modules.filter((m) => m.code !== "nlpd");
    base.modules.push({
      code: "ancien",
      libelle: "Ancien",
      description: "x",
      ordre: 1,
      systeme: false,
    });
    base.permissions = base.permissions.map((p) =>
      p.code === "client.lire" ? { ...p, libelle: "Autre libellé" } : p,
    );
    base.permissions.push({ ...base.permissions[0]!, code: "ancienne.permission" });
    const ecart = ecartCatalogue(base);
    expect(ecart.modulesManquants).toEqual(["nlpd"]);
    expect(ecart.modulesObsoletes).toEqual(["ancien"]);
    expect(ecart.permissionsDifferentes).toEqual(["client.lire"]);
    expect(ecart.permissionsObsoletes).toEqual(["ancienne.permission"]);
    expect(catalogueAJour(ecart)).toBe(false);
  });

  it("produit un SQL idempotent, apostrophes échappées, sans suppression", () => {
    const sql = sqlCatalogue();
    expect(sql).toContain('ON CONFLICT ("code") DO UPDATE');
    expect(sql).toContain("'Liste des clients, fiche groupe, ouverture d''un client'");
    expect(sql).not.toMatch(/DELETE|DROP|TRUNCATE/i);
    expect(sql.match(/^ {2}\('/gm)).toHaveLength(CODES_MODULES.length + codesPermissions.length);
  });
});
