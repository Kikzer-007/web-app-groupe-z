import { describe, expect, it } from "vitest";
import {
  depuisHeureZurich,
  estEchue,
  schemaActivite,
  schemaRetour,
  schemaTache,
  transitionTacheAutorisee,
  transitionsDepuis,
  trierTaches,
  type TacheTriable,
} from "@/lib/taches/regles";

const id = "0193b7c0-0000-7000-8000-000000000001";

describe("tâches : transitions", () => {
  it("n'autorise que les passages prévus", () => {
    expect(transitionTacheAutorisee("a_faire", "en_cours")).toBe(true);
    expect(transitionTacheAutorisee("a_faire", "terminee")).toBe(true);
    expect(transitionTacheAutorisee("en_cours", "a_faire")).toBe(true);
    expect(transitionTacheAutorisee("terminee", "a_faire")).toBe(true);
    expect(transitionTacheAutorisee("terminee", "en_cours")).toBe(false);
    expect(transitionTacheAutorisee("annulee", "terminee")).toBe(false);
    expect(transitionTacheAutorisee("a_faire", "a_faire")).toBe(false);
    expect(transitionsDepuis("annulee")).toEqual(["a_faire"]);
  });
});

describe("tâches : ordre d'affichage", () => {
  const aujourdhui = new Date("2026-12-08T00:00:00Z");
  const t = (n: string, partiel: Partial<TacheTriable>): TacheTriable & { n: string } => ({
    n,
    echeance: null,
    priorite: "normale",
    statut: "a_faire",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    ...partiel,
  });

  it("met les échues en premier, puis l'échéance, la priorité et l'ancienneté", () => {
    const liste = [
      t("sans", {}),
      t("demain", { echeance: new Date("2026-12-09T00:00:00Z") }),
      t("hier", { echeance: new Date("2026-12-07T00:00:00Z") }),
      t("sans-haute", { priorite: "haute" }),
      t("hier-terminee", { echeance: new Date("2026-12-07T00:00:00Z"), statut: "terminee" }),
      t("avant-hier", { echeance: new Date("2026-12-06T00:00:00Z"), priorite: "basse" }),
      t("sans-ancienne", { createdAt: new Date("2026-11-01T00:00:00Z") }),
    ];
    expect(trierTaches(liste, aujourdhui).map((x) => x.n)).toEqual([
      "avant-hier",
      "hier",
      "hier-terminee",
      "demain",
      "sans-haute",
      "sans-ancienne",
      "sans",
    ]);
  });

  it("une tâche close n'est jamais échue", () => {
    expect(estEchue(t("x", { echeance: new Date("2020-01-01T00:00:00Z") }), aujourdhui)).toBe(true);
    expect(
      estEchue(
        t("x", { echeance: new Date("2020-01-01T00:00:00Z"), statut: "annulee" }),
        aujourdhui,
      ),
    ).toBe(false);
    expect(estEchue(t("x", { echeance: aujourdhui }), aujourdhui)).toBe(false);
  });
});

describe("tâches : saisies", () => {
  it("normalise une tâche : numéro groupe, échéance, priorité par défaut, champs vides", () => {
    expect(
      schemaTache.parse({
        titre: "  Rappeler le client ",
        clientNumero: "42",
        echeance: "2026-12-24",
        description: "",
        responsableId: "",
        entite: "",
      }),
    ).toEqual({
      titre: "Rappeler le client",
      clientNumero: "Z-000042",
      echeance: new Date("2026-12-24T00:00:00Z"),
      priorite: "normale",
      description: undefined,
      responsableId: undefined,
      entite: undefined,
      clientId: undefined,
    });
    expect(schemaTache.safeParse({ titre: "" }).success).toBe(false);
    expect(schemaTache.safeParse({ titre: "x", clientNumero: "Dupont" }).success).toBe(false);
    expect(schemaTache.safeParse({ titre: "x", echeance: "31.02.2026" }).success).toBe(false);
    expect(schemaTache.parse({ titre: "x", echeance: "24.12.2026" }).echeance).toEqual(
      new Date("2026-12-24T00:00:00Z"),
    );
  });

  it("valide une activité avec date locale de Zurich", () => {
    const a = schemaActivite.parse({
      clientId: id,
      type: "appel",
      titre: "Appel de suivi",
      date: "2026-07-01T14:30",
      entite: "courtage",
    });
    // Heure d'été : 14:30 à Zurich = 12:30 UTC.
    expect(a.date?.toISOString()).toBe("2026-07-01T12:30:00.000Z");
    expect(schemaActivite.parse({ clientId: id, type: "note", titre: "x", date: "" }).date).toBe(
      undefined,
    );
    expect(schemaActivite.safeParse({ clientId: id, type: "sms", titre: "x" }).success).toBe(false);
  });

  it("convertit l'heure de Zurich en UTC, été comme hiver", () => {
    expect(depuisHeureZurich("2026-01-15T09:00")?.toISOString()).toBe("2026-01-15T08:00:00.000Z");
    expect(depuisHeureZurich("2026-07-15T09:00")?.toISOString()).toBe("2026-07-15T07:00:00.000Z");
    expect(depuisHeureZurich("n'importe quoi")).toBeNull();
  });

  it("n'accepte qu'un chemin de retour relatif", () => {
    expect(schemaRetour.parse("/clients/abc?onglet=taches")).toBe("/clients/abc?onglet=taches");
    expect(schemaRetour.parse("https://ailleurs.example")).toBe("/taches");
    expect(schemaRetour.parse("//ailleurs.example")).toBe("/taches");
    expect(schemaRetour.parse("")).toBe("/taches");
  });
});
