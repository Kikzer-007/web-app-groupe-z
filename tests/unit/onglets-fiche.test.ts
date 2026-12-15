import { describe, expect, it } from "vitest";
import { groupeDe, groupesVisibles, TOUS_LES_ONGLETS_GROUPES } from "@/lib/clients/onglets";

describe("onglets groupés de la fiche client", () => {
  it("chaque onglet appartient à un seul groupe", () => {
    expect(TOUS_LES_ONGLETS_GROUPES).toBe(true);
    expect(groupeDe("taches")).toBe("activite");
    expect(groupeDe("pieces")).toBe("documents");
    expect(groupeDe("fiduciaire")).toBe("services");
  });
  it("cinq groupes ; les services ne montrent que les entités de l'utilisateur", () => {
    const tous = groupesVisibles(["courtage", "fiduciaire", "informatique"]);
    expect(tous.map((g) => g.libelle)).toEqual([
      "Aperçu",
      "Services",
      "Activité",
      "Documents",
      "Confidentialité",
    ]);
    expect(groupesVisibles(["courtage"]).find((g) => g.code === "services")?.onglets).toEqual([
      "courtage",
    ]);
  });
  it("sans entité, le groupe Services disparaît", () => {
    expect(groupesVisibles([]).map((g) => g.code)).not.toContain("services");
  });
});
