import { describe, expect, it } from "vitest";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import {
  acteurDeDepart,
  calculerDroits,
  decider,
  deciderToutes,
  type Acteur,
} from "@/lib/authz/decider";
import { permissionEntite, ROLES_DE_DEPART, type Permission } from "@/lib/authz/permissions";

const acteur = (
  role: CodeRoleDepart | null,
  entites: Acteur["entites"] = [],
  actif = true,
): Acteur =>
  role ? acteurDeDepart(role, entites, { actif }) : { actif, roles: [], entites, permissions: [] };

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
  it("l'administrateur gère les utilisateurs mais ne voit aucun client ni ne gère les rôles", () => {
    expect(decider(admin, "utilisateur.gerer").ok).toBe(true);
    // Réservée au super-administrateur depuis l'étape 0.4.
    expect(decider(admin, "role.gerer").ok).toBe(false);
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
    ] as CodeRoleDepart[]) {
      for (const p of sensibles) {
        expect(ROLES_DE_DEPART[role]).not.toContain(p);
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
    const entites = ["courtage", "fiduciaire", "informatique"] as const;
    const directionFiscal = acteurDeDepart("direction", entites, {
      octrois: ["sensibilite.fiscal.lire"],
    });
    expect(decider(direction, "sensibilite.fiscal.lire").ok).toBe(false);
    expect(decider(directionFiscal, "sensibilite.fiscal.lire").ok).toBe(true);
    expect(directionFiscal.permissions).toContain("sensibilite.fiscal.lire");
    expect(directionFiscal.permissions).toContain("client.supprimer");
    expect(
      acteurDeDepart("direction", entites, { actif: false, octrois: ["sensibilite.fiscal.lire"] })
        .permissions,
    ).toEqual([]);
    // Jamais de doublon, toujours trié : la base reçoit une liste stable.
    const liste = acteurDeDepart("courtier", ["courtage"], {
      octrois: ["client.lire"],
    }).permissions;
    expect(new Set(liste).size).toBe(liste.length);
    expect([...liste].sort()).toEqual(liste);
  });
});

describe("calculerDroits — plusieurs rôles (lot 0, étape 0.2)", () => {
  const role = (code: string, permissions: string[], entites: Acteur["entites"], actif = true) => ({
    code,
    actif,
    permissions,
    entites,
  });

  it("additionne permissions et entités de tous les rôles actifs", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [
        role("courtier", ["client.lire", "sensibilite.sante.lire"], ["courtage"]),
        role("fiduciaire", ["client.lire", "sensibilite.salaire.lire"], ["fiduciaire"]),
      ],
      octrois: [],
    });
    expect(droits.roles).toEqual(["courtier", "fiduciaire"]);
    expect(droits.entites).toEqual(["courtage", "fiduciaire"]);
    expect(droits.permissions).toEqual([
      "client.lire",
      "sensibilite.salaire.lire",
      "sensibilite.sante.lire",
    ]);
  });

  it("ignore un rôle désactivé, et un compte sans rôle actif n'a aucun droit", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [
        role("courtier", ["client.lire"], ["courtage"]),
        role("ancien", ["client.supprimer"], ["informatique"], false),
      ],
      octrois: [],
    });
    expect(droits.permissions).toEqual(["client.lire"]);
    expect(droits.entites).toEqual(["courtage"]);
    const seulementDesactive = calculerDroits({
      actif: true,
      roles: [role("ancien", ["client.lire"], ["courtage"], false)],
      octrois: ["sensibilite.fiscal.lire"],
    });
    expect(seulementDesactive).toEqual({
      roles: [],
      permissions: [],
      entites: [],
      perimetres: {},
      superAdmin: false,
    });
  });

  it("ignore les permissions inconnues du catalogue", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [role("courtier", ["client.lire", "inconnue.lire"], ["courtage"])],
      octrois: ["toString"],
    });
    expect(droits.permissions).toEqual(["client.lire"]);
  });

  it("un rôle de départ calculé donne exactement sa liste validée", () => {
    for (const code of Object.keys(ROLES_DE_DEPART) as CodeRoleDepart[]) {
      expect(acteurDeDepart(code, []).permissions).toEqual(
        [...new Set(ROLES_DE_DEPART[code])].sort(),
      );
    }
  });
});

describe("calculerDroits — exceptions et périmètres (lot 0, étape 0.3)", () => {
  const courtier = {
    code: "courtier",
    actif: true,
    permissions: ["client.lire", "sensibilite.sante.lire", "tache.gerer"],
    entites: ["courtage"] as const,
  };

  it("une restriction retire une permission, même portée par un rôle ou un octroi", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [courtier, { ...courtier, code: "autre" }],
      octrois: ["sensibilite.sante.lire", "sensibilite.fiscal.lire"],
      restrictions: ["sensibilite.sante.lire"],
    });
    expect(droits.permissions).toEqual(["client.lire", "sensibilite.fiscal.lire", "tache.gerer"]);
  });

  it("une entité ajoutée s'additionne à celles des rôles", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [courtier],
      octrois: [],
      entitesAjoutees: ["fiduciaire", "courtage"],
    });
    expect(droits.entites).toEqual(["courtage", "fiduciaire"]);
    expect(decider({ actif: true, ...droits }, "entite.fiduciaire.acceder").ok).toBe(true);
  });

  it("un module désactivé retire ses permissions à tous, octrois compris", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [courtier],
      octrois: ["sensibilite.fiscal.lire"],
      modulesInactifs: ["historique_taches", "donnees_sensibles"],
    });
    expect(droits.permissions).toEqual(["client.lire"]);
  });

  it("périmètre : « entite » par défaut, le plus large des rôles, l'individuel l'emporte", () => {
    const restreint = {
      ...courtier,
      code: "restreint",
      perimetres: [{ module: "clients", perimetre: "clients_attribues" as const }],
    };
    expect(calculerDroits({ actif: true, roles: [courtier], octrois: [] }).perimetres).toEqual({});
    expect(calculerDroits({ actif: true, roles: [restreint], octrois: [] }).perimetres).toEqual({
      clients: "clients_attribues",
    });
    // Un second rôle sans ligne compte pour « entite », plus large.
    expect(
      calculerDroits({ actif: true, roles: [restreint, courtier], octrois: [] }).perimetres,
    ).toEqual({});
    expect(
      calculerDroits({
        actif: true,
        roles: [restreint, courtier],
        octrois: [],
        perimetres: [{ module: "clients", perimetre: "propre" }],
      }).perimetres,
    ).toEqual({ clients: "propre" });
  });

  it("les rôles de départ gardent l'annuaire complet pour la direction et l'administrateur", () => {
    expect(acteurDeDepart("direction", []).perimetres).toEqual({
      administration: "tout",
      collaborateurs: "tout",
      mandats: "tout",
    });
    expect(acteurDeDepart("administrateur", []).perimetres).toEqual({
      administration: "tout",
      collaborateurs: "tout",
    });
    expect(acteurDeDepart("courtier", ["courtage"]).perimetres).toEqual({});
  });
});

describe("calculerDroits — super-administrateur (lot 0, étape 0.4)", () => {
  it("le statut donne l'administration, le journal et les règles, même sans rôle", () => {
    const droits = calculerDroits({ actif: true, roles: [], octrois: [], superAdmin: true });
    expect(droits.superAdmin).toBe(true);
    expect(droits.permissions).toEqual(
      expect.arrayContaining(["utilisateur.gerer", "role.gerer", "audit.lire_tout", "regle.gerer"]),
    );
    expect(droits.permissions).not.toContain("client.lire");
    expect(droits.permissions).not.toContain("nlpd.effacer");
    expect(droits.perimetres).toEqual({ administration: "tout" });
    expect(decider({ actif: true, ...droits }, "role.gerer").ok).toBe(true);
  });

  it("un compte inactif perd le statut", () => {
    expect(
      calculerDroits({ actif: false, roles: [], octrois: [], superAdmin: true }).superAdmin,
    ).toBe(false);
  });

  it("une permission réservée ne vient jamais d'un rôle ni d'un octroi", () => {
    const droits = calculerDroits({
      actif: true,
      roles: [{ code: "x", actif: true, permissions: ["role.gerer", "audit.lire"], entites: [] }],
      octrois: ["role.gerer"],
    });
    expect(droits.permissions).toEqual(["audit.lire"]);
  });

  it("le statut s'ajoute aux rôles : un super-administrateur peut aussi être de la direction", () => {
    const direction = acteurDeDepart("direction", ["courtage"]);
    const droits = calculerDroits({
      actif: true,
      roles: [
        {
          code: "direction",
          actif: true,
          permissions: direction.permissions,
          entites: ["courtage"],
        },
      ],
      octrois: [],
      superAdmin: true,
    });
    expect(droits.permissions).toEqual(expect.arrayContaining(["client.lire", "role.gerer"]));
  });
});
