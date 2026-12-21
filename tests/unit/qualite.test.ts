import { describe, expect, it } from "vitest";
import {
  etatControle,
  lireReponses,
  messageQualite,
  schemaChecklist,
  schemaControle,
} from "@/lib/qualite/regles";

const ID = "01a27a52-72de-779d-8650-34bffe54645a";

describe("qualité : contrôle à quatre yeux (FMS lot 5, étape 5.0)", () => {
  it("état du contrôle : validé l'emporte, puis la demande, puis « à corriger »", () => {
    expect(etatControle(null, null)).toBe("a_demander");
    expect(etatControle(null, new Date())).toBe("demande");
    expect(etatControle("a_corriger", null)).toBe("a_corriger");
    expect(etatControle("a_corriger", new Date())).toBe("demande");
    expect(etatControle("valide", null)).toBe("valide");
  });
  it("lit les réponses des points, ignore le reste", () => {
    expect(
      lireReponses({
        [`point-${ID}`]: "non_conforme",
        "point-pas-un-id": "conforme",
        [`point-${ID.replace("a", "b")}`]: "peut-etre",
        tacheId: ID,
      }),
    ).toEqual({ [ID]: "non_conforme" });
  });
  it("saisies : résultat obligatoire, liste décochée = inactive", () => {
    expect(schemaControle.safeParse({ tacheId: ID }).success).toBe(false);
    expect(schemaControle.parse({ tacheId: ID, resultat: "a_corriger", commentaire: " " })).toEqual(
      { tacheId: ID, resultat: "a_corriger" },
    );
    expect(schemaChecklist.parse({ libelle: " Bouclement " })).toMatchObject({
      libelle: "Bouclement",
      actif: false,
    });
    expect(schemaChecklist.parse({ libelle: "TVA", actif: "on" }).actif).toBe(true);
  });
  it("reprend les messages de la base écrits pour l'utilisateur, pas les autres", () => {
    expect(messageQualite(new Error("ERROR: Dites ce qui est à corriger. CONTEXT: PL/pgSQL"))).toBe(
      "Dites ce qui est à corriger.",
    );
    expect(messageQualite(new Error("duplicate key value"))).toBeNull();
  });
});
