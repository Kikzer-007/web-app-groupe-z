import { describe, expect, it } from "vitest";
import {
  permissionsAccordables,
  peutAttribuer,
  schemaPermissionIndividuelle,
  verifierChangementCompte,
  verifierPermissionIndividuelle,
} from "@/lib/administration/regles";
import { permissionsDeDepart } from "@/lib/authz/permissions";

describe("administration des collaborateurs : règles", () => {
  const admin = permissionsDeDepart("administrateur");

  it("un administrateur ne peut ni se désactiver ni se retirer l'administration", () => {
    const changement = (roles: string[], actif = true) => ({ utilisateurId: "a1", roles, actif });
    expect(verifierChangementCompte("a1", changement(["administrateur"], false), admin)).toBe(
      "propre_compte_desactive",
    );
    expect(
      verifierChangementCompte("a1", changement(["direction"]), permissionsDeDepart("direction")),
    ).toBe("propre_role_retire");
    expect(verifierChangementCompte("a1", changement([]), [])).toBe("propre_role_retire");
    expect(verifierChangementCompte("a1", changement(["administrateur"]), admin)).toBeNull();
  });

  it("décide par permission : un autre rôle qui administre les collaborateurs suffit", () => {
    expect(
      verifierChangementCompte("a1", { utilisateurId: "a1", roles: ["rh"], actif: true }, [
        "utilisateur.gerer",
      ]),
    ).toBeNull();
  });

  it("un administrateur peut désactiver ou changer le rôle d'un autre collaborateur", () => {
    expect(
      verifierChangementCompte("a1", { utilisateurId: "u2", roles: [], actif: false }, []),
    ).toBeNull();
    expect(
      verifierChangementCompte(
        "a1",
        { utilisateurId: "u2", roles: ["fiduciaire"], actif: true },
        [],
      ),
    ).toBeNull();
  });

  it("les permissions nLPD ne s'accordent pas individuellement (Q18)", () => {
    expect(verifierPermissionIndividuelle(permissionsDeDepart("direction"), "nlpd.exporter")).toBe(
      "permission_non_accordable",
    );
    expect(verifierPermissionIndividuelle(permissionsDeDepart("direction"), "nlpd.effacer")).toBe(
      "permission_non_accordable",
    );
    expect(
      verifierPermissionIndividuelle(permissionsDeDepart("direction"), "entite.courtage.acceder"),
    ).toBe("permission_non_accordable");
  });

  it("une permission déjà portée par le rôle est refusée, une autre est accordable", () => {
    expect(
      verifierPermissionIndividuelle(permissionsDeDepart("courtier"), "sensibilite.sante.lire"),
    ).toBe("permission_deja_dans_le_role");
    expect(
      verifierPermissionIndividuelle(permissionsDeDepart("courtier"), "sensibilite.salaire.lire"),
    ).toBeNull();
    expect(
      verifierPermissionIndividuelle(permissionsDeDepart("direction"), "sensibilite.salaire.lire"),
    ).toBeNull();
    expect(verifierPermissionIndividuelle([], "client.lire")).toBeNull();
  });

  const superAdmin = { superAdmin: true, permissions: [], perimetres: {} };
  const administrateur = {
    superAdmin: false,
    permissions: permissionsDeDepart("administrateur"),
    perimetres: { administration: "tout" as const },
  };

  it("liste les permissions encore accordables", () => {
    const liste = permissionsAccordables(
      permissionsDeDepart("direction"),
      ["sensibilite.sante.lire"],
      superAdmin,
    );
    expect(liste).toContain("sensibilite.salaire.lire");
    expect(liste).toContain("sensibilite.fiscal.lire");
    expect(liste).not.toContain("sensibilite.sante.lire");
    expect(liste).not.toContain("client.lire");
    expect(liste).not.toContain("nlpd.exporter");
    expect(liste).not.toContain("role.gerer");
  });

  it("un administrateur n'accorde que ce qu'il détient (étape 0.4)", () => {
    const liste = permissionsAccordables([], [], administrateur);
    expect(liste).toContain("regle.gerer");
    expect(liste).not.toContain("client.lire");
    expect(liste).not.toContain("sensibilite.sante.lire");
    expect(liste).not.toContain("role.gerer");
  });
});

describe("peutAttribuer (FMS lot 0, étape 0.4)", () => {
  const superAdmin = { superAdmin: true, permissions: [], perimetres: {} };
  const admin = {
    superAdmin: false,
    permissions: permissionsDeDepart("administrateur"),
    perimetres: { administration: "tout" as const },
  };
  const normal = { superAdmin: false };
  const protege = { superAdmin: true };

  it("rôles, modules et statut : super-administrateur seulement", () => {
    for (const type of ["gerer_roles", "activer_module", "statut_super_admin"] as const) {
      expect(peutAttribuer(admin, null, { type })).toBe("reserve_super_admin");
      expect(peutAttribuer(superAdmin, null, { type })).toBeNull();
    }
  });

  it("personne d'autre qu'un super-administrateur ne touche à un super-administrateur", () => {
    expect(peutAttribuer(admin, protege, { type: "role" })).toBe("cible_super_admin");
    expect(peutAttribuer(admin, protege, { type: "restriction", permission: "audit.lire" })).toBe(
      "cible_super_admin",
    );
    expect(peutAttribuer(superAdmin, protege, { type: "role" })).toBeNull();
    expect(peutAttribuer(admin, normal, { type: "role" })).toBeNull();
    expect(peutAttribuer(admin, normal, { type: "entite" })).toBeNull();
  });

  it("octroi : seulement une permission détenue, jamais une permission réservée", () => {
    expect(peutAttribuer(admin, normal, { type: "octroi", permission: "regle.gerer" })).toBeNull();
    expect(peutAttribuer(admin, normal, { type: "octroi", permission: "client.lire" })).toBe(
      "permission_non_detenue",
    );
    expect(
      peutAttribuer(superAdmin, normal, { type: "octroi", permission: "client.lire" }),
    ).toBeNull();
    expect(peutAttribuer(superAdmin, normal, { type: "octroi", permission: "role.gerer" })).toBe(
      "permission_non_accordable",
    );
  });

  it("restreindre est toujours possible ; lever une restriction suit la règle de l'octroi", () => {
    expect(
      peutAttribuer(admin, normal, { type: "restriction", permission: "client.lire" }),
    ).toBeNull();
    expect(
      peutAttribuer(admin, normal, { type: "lever_restriction", permission: "client.lire" }),
    ).toBe("permission_non_detenue");
    expect(
      peutAttribuer(admin, normal, { type: "lever_restriction", permission: "audit.lire" }),
    ).toBeNull();
  });

  it("périmètre : pas plus large que le sien", () => {
    const p = (module: string, perimetre: "tout" | "entite" | "clients_attribues" | "propre") =>
      peutAttribuer(admin, normal, { type: "perimetre", module, perimetre });
    expect(p("clients", "tout")).toBe("perimetre_trop_large");
    expect(p("clients", "entite")).toBeNull();
    expect(p("clients", "clients_attribues")).toBeNull();
    expect(p("clients", "propre")).toBeNull();
    expect(p("administration", "tout")).toBeNull();
    expect(
      peutAttribuer(superAdmin, normal, {
        type: "perimetre",
        module: "clients",
        perimetre: "tout",
      }),
    ).toBeNull();
  });

  it("valide la saisie : permission connue et motif de 3 caractères au moins", () => {
    expect(
      schemaPermissionIndividuelle.safeParse({
        utilisateurId: "u",
        permission: "sensibilite.salaire.lire",
        motif: "  Remplacement de la fiduciaire pendant l'été  ",
      }),
    ).toMatchObject({
      success: true,
      data: { motif: "Remplacement de la fiduciaire pendant l'été" },
    });
    expect(
      schemaPermissionIndividuelle.safeParse({ utilisateurId: "u", permission: "x", motif: "abc" })
        .success,
    ).toBe(false);
    expect(
      schemaPermissionIndividuelle.safeParse({
        utilisateurId: "u",
        permission: "client.lire",
        motif: "  a ",
      }).success,
    ).toBe(false);
  });
});
