import { describe, expect, it } from "vitest";
import {
  actionsOffre,
  budgetDepuisLignes,
  lireFiltresOffres,
  messageOffre,
  offreARelancer,
  parametresOffres,
  schemaEnteteOffre,
  schemaLigneOffre,
  schemaStatutOffre,
} from "@/lib/offres/regles";

const id = "019392d0-0000-7000-8000-000000000001";
const autre = "019392d0-0000-7000-8000-000000000002";

describe("offres : règles", () => {
  it("les actions suivent le cycle de vie", () => {
    expect(actionsOffre("brouillon")).toEqual(["envoyer"]);
    expect(actionsOffre("envoyee")).toEqual(["brouillon", "accepter", "refuser", "expirer"]);
    expect(actionsOffre("expiree")).toEqual(["brouillon", "accepter", "refuser"]);
    expect(actionsOffre("acceptee")).toEqual([]);
    expect(actionsOffre("refusee")).toEqual([]);
  });

  it("à relancer : envoyée, sans réponse à sa date de relance", () => {
    const aujourdhui = new Date("2027-03-10T00:00:00Z");
    expect(
      offreARelancer({ statut: "envoyee", relanceLe: new Date("2027-03-10") }, aujourdhui),
    ).toBe(true);
    expect(
      offreARelancer({ statut: "envoyee", relanceLe: new Date("2027-03-11") }, aujourdhui),
    ).toBe(false);
    expect(
      offreARelancer({ statut: "acceptee", relanceLe: new Date("2027-03-01") }, aujourdhui),
    ).toBe(false);
  });

  it("une ligne lit les nombres à la suisse et exige une prestation ou un libellé", () => {
    const l = schemaLigneOffre.parse({
      offreId: id,
      quantite: "2,5",
      unite: "heure",
      prixUnitaire: "1'250.50",
      libelle: "Conseil",
    });
    expect(l).toMatchObject({ quantite: 2.5, prixUnitaire: 1250.5, libelle: "Conseil" });
    expect(
      schemaLigneOffre.safeParse({
        offreId: id,
        quantite: "1",
        unite: "forfait",
        prixUnitaire: "10",
      }).success,
    ).toBe(false);
    expect(
      schemaLigneOffre.safeParse({
        offreId: id,
        quantite: "0",
        unite: "forfait",
        prixUnitaire: "10",
        libelle: "x",
      }).success,
    ).toBe(false);
  });

  it("l'en-tête refuse une validité avant la date de l'offre", () => {
    const r = schemaEnteteOffre.safeParse({
      offreId: id,
      dateOffre: "2027-03-10",
      valableJusqua: "2027-03-09",
      responsableId: autre,
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("La validité ne peut précéder la date de l'offre");
  });

  it("le refus exige un motif ; la case « perdue » se lit", () => {
    expect(schemaStatutOffre.safeParse({ offreId: id, action: "refuser" }).success).toBe(false);
    expect(
      schemaStatutOffre.parse({
        offreId: id,
        action: "refuser",
        motifRefusId: autre,
        perdreOpportunite: "on",
      }),
    ).toMatchObject({ motifRefusId: autre, perdreOpportunite: true });
    expect(schemaStatutOffre.parse({ offreId: id, action: "envoyer" }).perdreOpportunite).toBe(
      false,
    );
  });

  it("le budget se reprend des lignes, par prestation", () => {
    expect(
      budgetDepuisLignes([
        { prestationId: "a", quantite: 10, unite: "heure", prixUnitaire: 140 },
        { prestationId: "a", quantite: 2.5, unite: "heure", prixUnitaire: 140 },
        { prestationId: "b", quantite: 1, unite: "forfait", prixUnitaire: 350 },
        { prestationId: "c", quantite: 1, unite: "heure", prixUnitaire: 100 },
        { prestationId: "c", quantite: 1, unite: "heure", prixUnitaire: 120 },
        { prestationId: null, quantite: 1, unite: "forfait", prixUnitaire: 99 },
      ]),
    ).toEqual([
      { prestationId: "a", minutes: 750, montant: 1750, tarifHoraire: 140 },
      { prestationId: "b", minutes: null, montant: 350, tarifHoraire: null },
      { prestationId: "c", minutes: 120, montant: 220, tarifHoraire: null },
    ]);
  });

  it("filtres : valeurs inconnues ramenées au défaut ; paramètres sans les vides", () => {
    const f = lireFiltresOffres({ vue: "xx", etat: "a_relancer", entite: "fiduciaire" });
    expect(f).toEqual({
      vue: "mes",
      etat: "a_relancer",
      entite: "fiduciaire",
      opportunite: undefined,
    });
    expect(parametresOffres(f, { etat: "toutes" })).toEqual({
      vue: "mes",
      etat: "toutes",
      entite: "fiduciaire",
    });
  });

  it("les messages de la base passent tels quels ; la RLS a un message à elle", () => {
    expect(messageOffre(new Error("ERROR: Indiquez le motif du refus."))).toBe(
      "Indiquez le motif du refus.",
    );
    expect(messageOffre(new Error("new row violates row-level security policy"))).toMatch(/accès/);
    expect(messageOffre(new Error("autre"))).toBeNull();
  });
});
