import { describe, expect, it } from "vitest";
import {
  compterParCause,
  etatControle,
  joursDepuis,
  lireAnomalies,
  lireFiltresQualite,
  moisDe,
  parametresQualite,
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
    const le = (resultat: "valide" | "a_corriger", iso = "2026-12-01") => ({
      resultat,
      createdAt: new Date(iso),
    });
    expect(etatControle(le("a_corriger"), null)).toBe("a_corriger");
    expect(etatControle(le("a_corriger"), new Date())).toBe("demande");
    expect(etatControle(le("valide"), null)).toBe("valide");
    // Travail repris après la validation : à redemander ; un contrôle plus récent vaut.
    const repris = new Date("2026-12-10");
    expect(etatControle(le("valide"), null, repris)).toBe("a_demander");
    expect(etatControle(le("valide"), new Date(), repris)).toBe("demande");
    expect(etatControle(le("valide", "2026-12-11"), null, repris)).toBe("valide");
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

  it("lit les anomalies par point et la libre ; ignore le vide et l'inconnu", () => {
    const CAUSE = "01a27a52-72de-779d-8650-34bffe546400";
    expect(
      lireAnomalies({
        [`cause-${ID}`]: CAUSE,
        [`gravite-${ID}`]: "majeure",
        [`description-${ID}`]: "  Relevé manquant  ",
        "cause-libre": CAUSE,
        "gravite-libre": "enorme",
        "description-libre": " ",
        "cause-pas-un-id": CAUSE,
        [`cause-${ID.replace("a", "c")}`]: "pas-une-cause",
      }),
    ).toEqual({
      [ID]: { cause: CAUSE, gravite: "majeure", description: "Relevé manquant" },
      libre: { cause: CAUSE },
    });
  });
});

describe("page Qualité (FMS lot 5, étape 5.1)", () => {
  const aujourdhui = new Date("2026-12-22T00:00:00Z");
  it("filtres : l'année en cours par défaut, une période et des identifiants valides", () => {
    const f = lireFiltresQualite({}, aujourdhui);
    expect([f.periode.type, f.periode.code]).toEqual(["annee", "2026"]);
    const g = lireFiltresQualite(
      { type: "trimestre", p: "2026-T3", prestation: ID, controleur: "x" },
      aujourdhui,
    );
    expect(g).toMatchObject({ prestation: ID, periode: { code: "2026-T3" } });
    expect(g.controleur).toBeUndefined();
    expect(parametresQualite(g, { p: "2026-T2" })).toEqual({
      type: "trimestre",
      p: "2026-T2",
      prestation: ID,
    });
    expect(moisDe(g.periode)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(moisDe(f.periode)).toHaveLength(12);
  });
  it("compte par cause et par mois, hors période exclue ; les plus fréquentes d'abord", () => {
    const a = (cause: string, iso: string, gravite = "mineure", statut = "ouverte") => ({
      cause,
      createdAt: new Date(iso),
      gravite: gravite as "mineure" | "majeure",
      statut: statut as "ouverte" | "corrigee" | "acceptee",
    });
    const lignes = compterParCause(
      [
        a("Pièce manquante", "2026-07-03T10:00:00Z", "majeure"),
        a("Erreur de saisie", "2026-07-04T10:00:00Z", "mineure", "corrigee"),
        a("Pièce manquante", "2026-09-30T23:00:00Z", "mineure", "acceptee"),
        a("Délai non tenu", "2026-10-01T00:00:00Z"),
      ],
      ["2026-07", "2026-08", "2026-09"],
    );
    expect(lignes).toEqual([
      {
        cause: "Pièce manquante",
        parMois: { "2026-07": 1, "2026-08": 0, "2026-09": 1 },
        total: 2,
        majeures: 1,
        ouvertes: 1,
      },
      {
        cause: "Erreur de saisie",
        parMois: { "2026-07": 1, "2026-08": 0, "2026-09": 0 },
        total: 1,
        majeures: 0,
        ouvertes: 0,
      },
    ]);
  });
  it("jours d'attente, jamais négatifs", () => {
    expect(joursDepuis(new Date("2026-12-19T15:00:00Z"), new Date("2026-12-22T09:00:00Z"))).toBe(2);
    expect(joursDepuis(new Date("2026-12-23T00:00:00Z"), aujourdhui)).toBe(0);
  });
});
