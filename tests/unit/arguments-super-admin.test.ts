import { describe, expect, it } from "vitest";
import { lireArgumentsSuperAdmin } from "@/lib/administration/arguments-super-admin";

describe("script acces:super-admin : arguments", () => {
  it("donner, retirer, lister", () => {
    expect(
      lireArgumentsSuperAdmin(["Killian@Exemple.test", "--motif", "  Mise en service "]),
    ).toEqual({ action: "donner", email: "killian@exemple.test", motif: "Mise en service" });
    expect(
      lireArgumentsSuperAdmin(["--retirer", "a@b.test", "--motif", "Départ du groupe"]),
    ).toEqual({ action: "retirer", email: "a@b.test", motif: "Départ du groupe" });
    expect(lireArgumentsSuperAdmin(["--liste"])).toEqual({ action: "liste" });
  });

  it("refuse une saisie incomplète", () => {
    expect(lireArgumentsSuperAdmin([])).toHaveProperty("erreur");
    expect(lireArgumentsSuperAdmin(["pas-une-adresse", "--motif", "abc"])).toHaveProperty("erreur");
    expect(lireArgumentsSuperAdmin(["a@b.test"])).toHaveProperty("erreur");
    expect(lireArgumentsSuperAdmin(["a@b.test", "--motif", " x "])).toHaveProperty("erreur");
    expect(lireArgumentsSuperAdmin(["a@b.test", "--force", "--motif", "abc"])).toHaveProperty(
      "erreur",
    );
    expect(lireArgumentsSuperAdmin(["a@b.test", "c@d.test", "--motif", "abc"])).toHaveProperty(
      "erreur",
    );
  });
});
