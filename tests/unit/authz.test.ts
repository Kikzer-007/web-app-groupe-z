import { describe, expect, it } from "vitest";
import type { RoleCode } from "@/generated/prisma/enums";
import { decider, deciderToutes, permissionsEffectives, type Acteur } from "@/lib/authz/decider";
import { MATRICE, permissionEntite, type Permission } from "@/lib/authz/permissions";

const acteur = (role: RoleCode | null, entites: Acteur["entites"] = [], actif = true): Acteur => ({
  role,
  entites,
  actif,
});

const courtier = acteur("courtier", ["courtage"]);
const fiduciaire = acteur("fiduciaire", ["fiduciaire"]);
const informaticien = acteur("informaticien", ["informatique"]);
const backOffice = acteur("back_office", ["courtage", "fiduciaire", "informatique"]);
const direction = acteur("direction", ["courtage", "fiduciaire", "informatique"]);
const admin = acteur("administrateur", []);

describe("decider — comptes", () => {
  it("refuse un compte inactif quel que soit le rôle", () => {
    expect(decider(acteur("direction", ["courtage"], false), "client.lire")).toEqual({
      ok: false,
      raison: "compte_inactif",
    });
  });
  it("refuse un compte sans rôle", () => {
    expect(decider(acteur(null, ["courtage"]), "client.lire")).toEqual({
      ok: false,
      raison: "sans_role",
    });
    expect(decider(acteur(null), permissionEntite("courtage"))).toEqual({
      ok: false,
      raison: "sans_role",
    });
  });
});

describe("decider — cloisonnement par entité", () => {
  it("un courtier accède au courtage et à rien d'autre", () => {
    expect(decider(courtier, "entite.courtage.acceder").ok).toBe(true);
    expect(decider(courtier, "entite.fiduciaire.acceder")).toEqual({
      ok: false,
      raison: "entite_non_autorisee",
    });
    expect(decider(courtier, "entite.informatique.acceder").ok).toBe(false);
  });
  it("fiduciaire et informaticien de même", () => {
    expect(decider(fiduciaire, "entite.fiduciaire.acceder").ok).toBe(true);
    expect(decider(fiduciaire, "entite.courtage.acceder").ok).toBe(false);
    expect(decider(informaticien, "entite.informatique.acceder").ok).toBe(true);
    expect(decider(informaticien, "entite.fiduciaire.acceder").ok).toBe(false);
  });
  it("back-office et direction accèdent aux trois entités", () => {
    for (const a of [backOffice, direction]) {
      for (const e of ["courtage", "fiduciaire", "informatique"] as const) {
        expect(decider(a, permissionEntite(e)).ok).toBe(true);
      }
    }
  });
  it("l'administrateur n'accède à aucune entité", () => {
    for (const e of ["courtage", "fiduciaire", "informatique"] as const) {
      expect(decider(admin, permissionEntite(e))).toEqual({
        ok: false,
        raison: "entite_non_autorisee",
      });
    }
  });
  it("l'accès aux entités vient des données (role_entite), pas de la matrice", () => {
    // Un courtier à qui l'on retirerait le courtage en base n'y accède plus.
    expect(decider(acteur("courtier", []), "entite.courtage.acceder").ok).toBe(false);
  });
});

describe("decider — matrice", () => {
  it("les rôles opérationnels lisent et écrivent la fiche client, sans la supprimer", () => {
    for (const a of [courtier, fiduciaire, informaticien, backOffice]) {
      expect(decider(a, "client.lire").ok).toBe(true);
      expect(decider(a, "client.ecrire").ok).toBe(true);
      expect(decider(a, "client.supprimer")).toEqual({ ok: false, raison: "permission_absente" });
    }
  });
  it("seule la direction supprime un client", () => {
    expect(decider(direction, "client.supprimer").ok).toBe(true);
  });
  it("l'administrateur gère utilisateurs et rôles mais ne voit aucun client", () => {
    expect(decider(admin, "utilisateur.gerer").ok).toBe(true);
    expect(decider(admin, "role.gerer").ok).toBe(true);
    expect(decider(admin, "client.lire").ok).toBe(false);
    expect(decider(courtier, "utilisateur.gerer").ok).toBe(false);
    expect(decider(direction, "role.gerer").ok).toBe(false);
  });
  it("direction et administrateur lisent tout le journal, les autres seulement le leur", () => {
    expect(decider(direction, "audit.lire_tout").ok).toBe(true);
    expect(decider(admin, "audit.lire_tout").ok).toBe(true);
    expect(decider(courtier, "audit.lire_tout").ok).toBe(false);
    expect(decider(courtier, "audit.lire").ok).toBe(true);
  });
  it("les permissions sensibles sont limitées aux rôles validés (Q14)", () => {
    const sensibles: Permission[] = [
      "sensibilite.sante.lire",
      "sensibilite.salaire.lire",
      "sensibilite.fiscal.lire",
    ];
    for (const role of [
      "informaticien",
      "back_office",
      "direction",
      "administrateur",
    ] as RoleCode[]) {
      for (const p of sensibles) {
        expect(MATRICE[role]).not.toContain(p);
      }
    }
  });
});

describe("deciderToutes", () => {
  it("s'arrête au premier refus", () => {
    expect(
      deciderToutes(courtier, ["client.lire", "entite.fiduciaire.acceder", "client.ecrire"]),
    ).toEqual({
      ok: false,
      raison: "entite_non_autorisee",
    });
    expect(deciderToutes(courtier, ["client.lire", "entite.courtage.acceder"]).ok).toBe(true);
  });
});

describe("decider — phase 1 : sensibilité, nLPD, permissions individuelles", () => {
  it("santé pour les courtiers, salaire et fiscal pour la fiduciaire, rien pour la direction", () => {
    expect(decider(courtier, "sensibilite.sante.lire").ok).toBe(true);
    expect(decider(courtier, "sensibilite.salaire.lire").ok).toBe(false);
    expect(decider(fiduciaire, "sensibilite.salaire.lire").ok).toBe(true);
    expect(decider(fiduciaire, "sensibilite.fiscal.lire").ok).toBe(true);
    expect(decider(direction, "sensibilite.salaire.lire")).toEqual({
      ok: false,
      raison: "permission_absente",
    });
    expect(decider(backOffice, "sensibilite.fiscal.lire").ok).toBe(false);
  });
  it("nLPD : administrateur seulement (Q18)", () => {
    expect(decider(admin, "nlpd.exporter").ok).toBe(true);
    expect(decider(admin, "nlpd.effacer").ok).toBe(true);
    expect(decider(direction, "nlpd.effacer").ok).toBe(false);
    expect(decider(admin, "client.lire").ok).toBe(false);
  });
  it("une permission individuelle s'ajoute au rôle et apparaît dans les permissions effectives", () => {
    const directionFiscal: Acteur = {
      ...direction,
      permissionsSupplementaires: ["sensibilite.fiscal.lire"],
    };
    expect(decider(directionFiscal, "sensibilite.fiscal.lire").ok).toBe(true);
    expect(permissionsEffectives(directionFiscal)).toContain("sensibilite.fiscal.lire");
    expect(permissionsEffectives(directionFiscal)).toContain("client.supprimer");
    expect(permissionsEffectives({ ...directionFiscal, actif: false })).toEqual([]);
    // Jamais de doublon, toujours trié : la base reçoit une liste stable.
    const avecDoublon: Acteur = { ...courtier, permissionsSupplementaires: ["client.lire"] };
    const liste = permissionsEffectives(avecDoublon);
    expect(new Set(liste).size).toBe(liste.length);
    expect([...liste].sort()).toEqual(liste);
  });
});
