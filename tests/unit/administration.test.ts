import { describe, expect, it } from "vitest";
import {
  permissionsAccordables,
  schemaPermissionIndividuelle,
  verifierChangementCompte,
  verifierPermissionIndividuelle,
} from "@/lib/administration/regles";
import { permissionsDeDepart } from "@/lib/authz/permissions";

describe("administration des collaborateurs : règles", () => {
  it("un administrateur ne peut pas se désactiver ni se retirer son rôle", () => {
    expect(
      verifierChangementCompte("a1", {
        utilisateurId: "a1",
        roles: ["administrateur"],
        actif: false,
      }),
    ).toBe("propre_compte_desactive");
    expect(
      verifierChangementCompte("a1", { utilisateurId: "a1", roles: ["direction"], actif: true }),
    ).toBe("propre_role_retire");
    expect(verifierChangementCompte("a1", { utilisateurId: "a1", roles: [], actif: true })).toBe(
      "propre_role_retire",
    );
    expect(
      verifierChangementCompte("a1", {
        utilisateurId: "a1",
        roles: ["administrateur"],
        actif: true,
      }),
    ).toBeNull();
  });

  it("un administrateur peut désactiver ou changer le rôle d'un autre collaborateur", () => {
    expect(verifierChangementCompte("a1", { utilisateurId: "u2", roles: [], actif: false })).toBe(
      null,
    );
    expect(
      verifierChangementCompte("a1", { utilisateurId: "u2", roles: ["fiduciaire"], actif: true }),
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

  it("liste les permissions encore accordables", () => {
    const liste = permissionsAccordables(permissionsDeDepart("direction"), [
      "sensibilite.sante.lire",
    ]);
    expect(liste).toContain("sensibilite.salaire.lire");
    expect(liste).toContain("sensibilite.fiscal.lire");
    expect(liste).not.toContain("sensibilite.sante.lire");
    expect(liste).not.toContain("client.lire");
    expect(liste).not.toContain("nlpd.exporter");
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
