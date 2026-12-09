import { describe, expect, it } from "vitest";
import {
  bornesMois,
  cleMois,
  documentCompatible,
  grilleMois,
  messageRelanceClient,
  moisVoisin,
  planifierRelances,
  recalculerRelances,
  relanceDue,
  schemaDemandePiece,
  schemaEcheance,
  schemaFiltresEcheances,
  schemaTraitementDemande,
  titreTacheRelance,
  transitionDemandeAutorisee,
} from "@/lib/echeances/regles";

/** Phase 3, étape 5 : planification des relances, calendrier, saisies, demandes de pièces. */

const jour = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("planifierRelances", () => {
  it("prévoit J-30, J-10, J-3 pour le client et J-7, J pour le collaborateur", () => {
    const relances = planifierRelances(
      { date: jour("2027-03-01"), relancesClient: true, relancesCollaborateur: true },
      jour("2026-12-09"),
    );
    expect(
      relances.map(
        (r) =>
          `${r.destinataire}:${r.joursAvant}:${r.prevueLe.toISOString().slice(0, 10)}:${r.canal}`,
      ),
    ).toEqual([
      "client:30:2027-01-30:courriel",
      "client:10:2027-02-19:courriel",
      "client:3:2027-02-26:courriel",
      "collaborateur:7:2027-02-22:tache",
      "collaborateur:0:2027-03-01:tache",
    ]);
  });
  it("ne crée pas les relances déjà passées ni celles d'un destinataire désactivé", () => {
    const relances = planifierRelances(
      { date: jour("2026-12-14"), relancesClient: true, relancesCollaborateur: false },
      jour("2026-12-09"),
    );
    expect(relances.map((r) => r.joursAvant)).toEqual([3]);
    expect(
      planifierRelances(
        { date: jour("2026-12-14"), relancesClient: false, relancesCollaborateur: true },
        jour("2026-12-09"),
      ).map((r) => r.joursAvant),
    ).toEqual([0]);
  });
});

describe("recalculerRelances", () => {
  const existantes = [
    {
      id: "a",
      destinataire: "client" as const,
      joursAvant: 30,
      prevueLe: jour("2027-01-30"),
      statut: "envoyee" as const,
    },
    {
      id: "b",
      destinataire: "client" as const,
      joursAvant: 10,
      prevueLe: jour("2027-02-19"),
      statut: "prevue" as const,
    },
    {
      id: "c",
      destinataire: "collaborateur" as const,
      joursAvant: 7,
      prevueLe: jour("2027-02-22"),
      statut: "prevue" as const,
    },
  ];
  it("garde les envoyées, déplace les prévues dont la date change, annule celles qui disparaissent, crée les nouvelles", () => {
    const plan = recalculerRelances(
      existantes,
      planifierRelances(
        { date: jour("2027-03-15"), relancesClient: true, relancesCollaborateur: false },
        jour("2026-12-09"),
      ),
    );
    expect(plan.aCreer.map((r) => r.joursAvant)).toEqual([3]);
    expect(plan.aDeplacer).toEqual([{ id: "b", prevueLe: jour("2027-03-05") }]);
    expect(plan.aAnnuler).toEqual(["c"]);
  });
  it("réactive une relance annulée quand elle redevient voulue et n'annule rien si tout est encore voulu", () => {
    const plan = recalculerRelances(
      [
        {
          id: "z",
          destinataire: "client",
          joursAvant: 3,
          prevueLe: jour("2027-02-26"),
          statut: "annulee",
        },
      ],
      planifierRelances(
        { date: jour("2027-03-01"), relancesClient: true, relancesCollaborateur: false },
        jour("2027-02-20"),
      ),
    );
    expect(plan.aDeplacer).toEqual([{ id: "z", prevueLe: jour("2027-02-26") }]);
    expect(plan.aAnnuler).toEqual([]);
  });
  it("tout annuler quand l'échéance est traitée", () => {
    const plan = recalculerRelances(existantes, []);
    expect(plan.aAnnuler).toEqual(["b", "c"]);
    expect(plan.aCreer).toEqual([]);
  });
});

describe("relanceDue", () => {
  it("est due le jour prévu ou après, seulement si encore prévue", () => {
    expect(
      relanceDue(
        { statut: "prevue", prevueLe: jour("2026-12-09") },
        new Date("2026-12-09T15:00:00Z"),
      ),
    ).toBe(true);
    expect(relanceDue({ statut: "prevue", prevueLe: jour("2026-12-01") }, jour("2026-12-09"))).toBe(
      true,
    );
    expect(relanceDue({ statut: "prevue", prevueLe: jour("2026-12-10") }, jour("2026-12-09"))).toBe(
      false,
    );
    expect(
      relanceDue({ statut: "envoyee", prevueLe: jour("2026-12-01") }, jour("2026-12-09")),
    ).toBe(false);
  });
});

describe("calendrier", () => {
  it("construit la grille du lundi au dimanche (décembre 2026 : 5 semaines, commence le 30.11)", () => {
    const grille = grilleMois("2026-12");
    expect(grille).toHaveLength(5);
    expect(grille[0]?.[0]?.iso).toBe("2026-11-30");
    expect(grille[0]?.[0]?.dansLeMois).toBe(false);
    expect(grille[0]?.[1]?.iso).toBe("2026-12-01");
    expect(grille[4]?.[6]?.iso).toBe("2027-01-03");
    expect(grille.flat().filter((j) => j.dansLeMois)).toHaveLength(31);
  });
  it("gère février 2027 (commence un lundi, 4 semaines) et la navigation entre mois", () => {
    const fevrier = grilleMois("2027-02");
    expect(fevrier).toHaveLength(4);
    expect(fevrier[0]?.[0]?.iso).toBe("2027-02-01");
    expect(moisVoisin("2026-12", 1)).toBe("2027-01");
    expect(moisVoisin("2027-01", -1)).toBe("2026-12");
    expect(cleMois(jour("2026-12-09"))).toBe("2026-12");
    expect(bornesMois("2026-12")).toEqual({ du: jour("2026-12-01"), au: jour("2027-01-01") });
  });
});

describe("messages de relance", () => {
  it("formate la date suisse et ne cite que le libellé", () => {
    const m = messageRelanceClient({
      libelle: "Décompte TVA",
      date: jour("2027-01-31"),
      type: "tva",
      clientNom: "Boulangerie Fictive SA",
      entiteNom: "Fiduciaire Z",
      joursAvant: 10,
    });
    expect(m.sujet).toBe("Rappel : Décompte TVA le 31.01.2027");
    expect(m.texte).toContain("dans 10 jours, le 31.01.2027");
    expect(titreTacheRelance({ libelle: "Décompte TVA", clientNom: "Boulangerie" }, 0)).toBe(
      "Échéance aujourd'hui : Décompte TVA (Boulangerie)",
    );
    expect(titreTacheRelance({ libelle: "Décompte TVA", clientNom: "Boulangerie" }, 7)).toBe(
      "Échéance dans 7 jours : Décompte TVA (Boulangerie)",
    );
  });
});

describe("saisies", () => {
  it("lit une échéance depuis un formulaire (cases à cocher absentes = faux)", () => {
    const lu = schemaEcheance.parse({
      clientNumero: "12",
      entite: "fiduciaire",
      type: "tva",
      libelle: "Décompte TVA",
      date: "2027-01-31",
      relancesClient: "1",
      responsableId: "",
    });
    expect(lu.clientNumero).toBe("Z-000012");
    expect(lu.relancesClient).toBe(true);
    expect(lu.relancesCollaborateur).toBe(false);
    expect(lu.responsableId).toBeUndefined();
    expect(
      schemaEcheance.safeParse({
        clientNumero: "Z-1",
        entite: "banque",
        type: "tva",
        libelle: "x",
        date: "2027-01-31",
      }).success,
    ).toBe(false);
  });
  it("tolère des filtres inconnus et exige un motif ou un document selon l'action", () => {
    expect(
      schemaFiltresEcheances.parse({ vue: "semaine", mois: "2026-13", type: "tva" }),
    ).toMatchObject({
      vue: "mois",
      mois: undefined,
      type: "tva",
    });
    const id = "019392d0-0000-7000-8000-000000000001";
    expect(schemaTraitementDemande.safeParse({ demandeId: id, action: "joindre" }).success).toBe(
      false,
    );
    expect(
      schemaTraitementDemande.safeParse({ demandeId: id, action: "refuser", commentaire: "" })
        .success,
    ).toBe(false);
    expect(schemaTraitementDemande.parse({ demandeId: id, action: "valider" }).action).toBe(
      "valider",
    );
    expect(
      schemaDemandePiece.parse({
        clientId: id,
        entite: "courtage",
        libelle: "Police",
        categorieAttendue: "police",
        echeanceId: "",
      }).echeanceId,
    ).toBeUndefined();
  });
});

describe("demandes de pièces", () => {
  it("suit demandée → déposée → validée | refusée → déposée", () => {
    expect(transitionDemandeAutorisee("demandee", "deposee")).toBe(true);
    expect(transitionDemandeAutorisee("demandee", "validee")).toBe(false);
    expect(transitionDemandeAutorisee("deposee", "refusee")).toBe(true);
    expect(transitionDemandeAutorisee("refusee", "deposee")).toBe(true);
    expect(transitionDemandeAutorisee("validee", "deposee")).toBe(false);
  });
  it("n'accepte qu'un document de la catégorie attendue, sauf « autre »", () => {
    expect(documentCompatible({ categorieAttendue: "comptable" }, { categorie: "comptable" })).toBe(
      true,
    );
    expect(documentCompatible({ categorieAttendue: "comptable" }, { categorie: "police" })).toBe(
      false,
    );
    expect(documentCompatible({ categorieAttendue: "autre" }, { categorie: "police" })).toBe(true);
  });
});
