import { describe, expect, it } from "vitest";
import { parametresPour } from "@/lib/db/contexte";

describe("parametresPour", () => {
  it("sérialise un utilisateur avec ses entités triées et dédoublonnées", () => {
    const p = parametresPour({
      type: "utilisateur",
      utilisateurId: "u1",
      role: "back_office",
      entites: ["informatique", "courtage", "courtage"],
      requete: { requeteId: "r1", ip: "10.0.0.1", userAgent: "ua" },
    });
    expect(p["app.acteur_type"]).toBe("utilisateur");
    expect(p["app.utilisateur_id"]).toBe("u1");
    expect(p["app.role"]).toBe("back_office");
    expect(p["app.entites"]).toBe("courtage,informatique");
    expect(p["app.requete_id"]).toBe("r1");
  });

  it("donne les trois entités à un service et aucun utilisateur", () => {
    const p = parametresPour({ type: "service", libelle: "windmill" });
    expect(p["app.utilisateur_id"]).toBe("");
    expect(p["app.role"]).toBe("service");
    expect(p["app.acteur_libelle"]).toBe("windmill");
    expect(p["app.entites"]).toBe("courtage,fiduciaire,informatique");
  });

  it("tronque un user agent trop long", () => {
    const p = parametresPour({
      type: "systeme",
      libelle: "seed",
      requete: { userAgent: "x".repeat(2000) },
    });
    expect(p["app.user_agent"]).toHaveLength(512);
  });
});
