import { describe, expect, it } from "vitest";
import {
  adresseDepuisFiche,
  ageEnJours,
  chargeUtile,
  debiteurDepuisFiche,
  differences,
  lireDonneesFormulaire,
  lireMiseAJourOrdre,
  messageEchec,
  resumeElement,
  schemaCreationElement,
  schemaFiltresOrdres,
  schemaTraitement,
  SYSTEME_PAR_TYPE,
  transitionOrdreAutorisee,
  TYPES_ELEMENT,
  validerDonneesElement,
} from "@/lib/validation/regles";

/** Phase 3, étape 6 : règles pures de la file de validation et des ordres externes. */

const PIECE = {
  date: "2026-11-01",
  libelle: "Prime Assureur Fictif",
  compteDebit: "6300",
  compteCredit: "2000",
  montant: 1200,
  codeTva: "exonere",
  reference: "POL-42",
};

describe("schémas des données par type", () => {
  it("une pièce comptable valide est acceptée telle quelle", () => {
    const r = validerDonneesElement("piece_comptable", PIECE);
    expect(r).toEqual({ ok: true, donnees: PIECE });
  });

  it("une pièce comptable refuse un montant nul, un compte non numérique et un code TVA inconnu", () => {
    const r = validerDonneesElement("piece_comptable", {
      ...PIECE,
      montant: 0,
      compteDebit: "63A0",
      codeTva: "x",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.erreurs).sort()).toEqual(["codeTva", "compteDebit", "montant"]);
      expect(r.message).toMatch(/compte|Montant|TVA/);
    }
  });

  it("une pièce comptable refuse une date impossible et plus de deux décimales", () => {
    expect(validerDonneesElement("piece_comptable", { ...PIECE, date: "2026-13-45" }).ok).toBe(
      false,
    );
    expect(validerDonneesElement("piece_comptable", { ...PIECE, montant: 10.005 }).ok).toBe(false);
    expect(validerDonneesElement("piece_comptable", { ...PIECE, montant: 10.5 }).ok).toBe(true);
  });

  it("une adresse Abacus normalise le pays et la langue, et contrôle le NPA", () => {
    const r = validerDonneesElement("adresse_abacus", { nom: "Boulangerie Fictive", npa: "1200" });
    expect(r).toEqual({
      ok: true,
      donnees: {
        nom: "Boulangerie Fictive",
        rue: null,
        numero: null,
        complement: null,
        npa: "1200",
        localite: null,
        pays: "CH",
        email: null,
        telephone: null,
        langue: "fr",
      },
    });
    expect(validerDonneesElement("adresse_abacus", { nom: "X", npa: "12" }).ok).toBe(false);
    expect(validerDonneesElement("adresse_abacus", { nom: "X", email: "pas-un-mail" }).ok).toBe(
      false,
    );
    expect(validerDonneesElement("adresse_abacus", { nom: "X", pays: "fr" })).toMatchObject({
      ok: true,
      donnees: { pays: "FR" },
    });
  });

  it("un débiteur exige le numéro d'adresse et borne le délai de paiement", () => {
    expect(validerDonneesElement("debiteur_abacus", { nom: "X", conditionsPaiement: 30 }).ok).toBe(
      false,
    );
    expect(
      validerDonneesElement("debiteur_abacus", {
        nom: "X",
        numeroAdresse: "A-12",
        conditionsPaiement: 400,
      }).ok,
    ).toBe(false);
    expect(
      validerDonneesElement("debiteur_abacus", {
        nom: "X",
        numeroAdresse: "A-12",
        conditionsPaiement: "30",
      }),
    ).toEqual({
      ok: true,
      donnees: { nom: "X", numeroAdresse: "A-12", conditionsPaiement: 30, devise: "CHF" },
    });
  });

  it("une valeur de salaire exige une période AAAA-MM", () => {
    const base = { matricule: "42", genreSalaire: "1000", montant: 500 };
    expect(validerDonneesElement("valeur_salaire", { ...base, periode: "2026-11" }).ok).toBe(true);
    expect(validerDonneesElement("valeur_salaire", { ...base, periode: "2026-13" }).ok).toBe(false);
    expect(validerDonneesElement("valeur_salaire", { ...base, periode: "11.2026" }).ok).toBe(false);
  });

  it("chaque type a un système maître", () => {
    for (const t of TYPES_ELEMENT) {
      expect(SYSTEME_PAR_TYPE[t]).toBe("abacus");
    }
  });
});

describe("lecture d'un formulaire", () => {
  it("lit les champs préfixés « donnees. », convertit les montants suisses et ignore le reste", () => {
    const r = lireDonneesFormulaire("piece_comptable", {
      "donnees.date": "2026-11-01",
      "donnees.libelle": " Prime ",
      "donnees.compteDebit": "6300",
      "donnees.compteCredit": "2000",
      "donnees.montant": "1'250.50",
      "donnees.codeTva": "normal",
      "donnees.reference": "",
      action: "modifier",
    });
    expect(r).toEqual({
      ok: true,
      donnees: {
        date: "2026-11-01",
        libelle: "Prime",
        compteDebit: "6300",
        compteCredit: "2000",
        montant: 1250.5,
        codeTva: "normal",
        reference: null,
      },
    });
  });

  it("signale le premier champ manquant", () => {
    const r = lireDonneesFormulaire("valeur_salaire", { "donnees.matricule": "42" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs["genreSalaire"]).toBe("Genre de salaire obligatoire");
  });
});

describe("différences, résumé, charge utile", () => {
  it("liste seulement les champs modifiés, en texte", () => {
    expect(differences(PIECE, { ...PIECE, montant: 1300, reference: null })).toEqual([
      { champ: "montant", avant: "1200", apres: "1300" },
      { champ: "reference", avant: "POL-42", apres: "" },
    ]);
    expect(differences(PIECE, { ...PIECE })).toEqual([]);
  });

  it("résume chaque type sur une ligne (montants au format suisse)", () => {
    expect(resumeElement("piece_comptable", PIECE)).toBe(
      "Prime Assureur Fictif · CHF 1'200.00 · 6300 / 2000",
    );
    expect(
      resumeElement("adresse_abacus", { nom: "Boulangerie", npa: "1200", localite: "Genève" }),
    ).toBe("Boulangerie, 1200 Genève");
    expect(resumeElement("debiteur_abacus", { nom: "Boulangerie", numeroAdresse: "A-1" })).toBe(
      "Boulangerie · adresse n° A-1",
    );
    expect(
      resumeElement("valeur_salaire", {
        matricule: "42",
        genreSalaire: "1000",
        montant: 500,
        periode: "2026-11",
      }),
    ).toBe("42 · 1000 · CHF 500.00 · 2026-11");
  });

  it("la charge utile fige une copie des données, le client et l'origine de l'élément", () => {
    const donnees = { ...PIECE };
    const client = { id: "c1", numeroGroupe: "Z-000001", nom: "Prime SA", identifiantAbacus: null };
    const charge = chargeUtile(
      { id: "e1", type: "piece_comptable", origine: "regle" },
      client,
      donnees,
    );
    donnees.montant = 999;
    expect(charge).toEqual({
      version: 1,
      systeme: "abacus",
      type: "piece_comptable",
      client,
      donnees: PIECE,
      element: { id: "e1", origine: "regle" },
    });
  });

  it("le message d'échec vient de la réponse du système maître", () => {
    expect(messageEchec({ message: "Compte 6300 inconnu" })).toBe("Compte 6300 inconnu");
    expect(messageEchec({ identifiant: "12" })).toBeNull();
    expect(messageEchec(null)).toBeNull();
  });

  it("l'âge se compte en jours entiers, jamais négatif", () => {
    const now = new Date("2026-12-09T10:00:00Z");
    expect(ageEnJours(new Date("2026-12-07T12:00:00Z"), now)).toBe(1);
    expect(ageEnJours(new Date("2026-12-10T00:00:00Z"), now)).toBe(0);
  });
});

describe("propositions depuis la fiche", () => {
  const fiche = {
    nom: "Boulangerie Fictive Sàrl",
    adresseRue: "Rue du Four",
    adresseNumero: "3",
    adresseComplement: null,
    npa: "1204",
    localite: "Genève",
    pays: "CH",
    email: "contact@boulangerie-fictive.test",
    telephone: "+41 22 000 00 00",
    langue: "fr",
  };
  it("l'adresse reprend les coordonnées de la fiche et passe le schéma", () => {
    const adresse = adresseDepuisFiche(fiche);
    expect(adresse).toMatchObject({
      nom: fiche.nom,
      rue: "Rue du Four",
      npa: "1204",
      langue: "fr",
    });
    expect(validerDonneesElement("adresse_abacus", adresse).ok).toBe(true);
    expect(adresseDepuisFiche({ ...fiche, langue: "rm" }).langue).toBe("fr");
  });
  it("le débiteur se rattache au numéro d'adresse Abacus avec 30 jours par défaut", () => {
    expect(debiteurDepuisFiche(fiche, "A-77")).toEqual({
      nom: fiche.nom,
      numeroAdresse: "A-77",
      conditionsPaiement: 30,
      devise: "CHF",
    });
  });
});

describe("saisies des écrans", () => {
  it("la création manuelle normalise le numéro groupe et limite les types", () => {
    expect(schemaCreationElement.parse({ clientNumero: "12", type: "piece_comptable" })).toEqual({
      clientNumero: "Z-000012",
      type: "piece_comptable",
    });
    expect(
      schemaCreationElement.safeParse({ clientNumero: "12", type: "adresse_abacus" }).success,
    ).toBe(false);
  });

  it("rejeter exige un motif ; valider et modifier non", () => {
    const id = "0193a000-0000-7000-8000-000000000001";
    expect(
      schemaTraitement.safeParse({ elementId: id, action: "rejeter", motif: " " }).success,
    ).toBe(false);
    expect(schemaTraitement.parse({ elementId: id, action: "rejeter", motif: "Doublon" })).toEqual({
      elementId: id,
      action: "rejeter",
      motif: "Doublon",
    });
    expect(schemaTraitement.parse({ elementId: id, action: "valider" })).toEqual({
      elementId: id,
      action: "valider",
      motif: undefined,
    });
  });

  it("les filtres des ordres tolèrent les valeurs inconnues", () => {
    expect(schemaFiltresOrdres.parse({ statut: "x", limite: "abc" })).toEqual({
      statut: undefined,
      systeme: undefined,
      limite: 100,
    });
    expect(schemaFiltresOrdres.parse({ statut: "echec", limite: "5" })).toEqual({
      statut: "echec",
      systeme: undefined,
      limite: 5,
    });
  });
});

describe("ordres externes", () => {
  it("les transitions sont fermées : confirmé et échec sont terminaux", () => {
    expect(transitionOrdreAutorisee("en_attente", "pris_en_charge")).toBe(true);
    expect(transitionOrdreAutorisee("en_attente", "confirme")).toBe(true);
    expect(transitionOrdreAutorisee("pris_en_charge", "echec")).toBe(true);
    expect(transitionOrdreAutorisee("confirme", "echec")).toBe(false);
    expect(transitionOrdreAutorisee("echec", "en_attente")).toBe(false);
    expect(transitionOrdreAutorisee("pris_en_charge", "en_attente")).toBe(false);
  });

  it("le corps du PATCH exige l'identifiant pour confirmer et le message pour l'échec", () => {
    expect(lireMiseAJourOrdre({ statut: "confirme", identifiant: "P-2026-18" })).toEqual({
      ok: true,
      maj: { statut: "confirme", identifiant: "P-2026-18" },
    });
    expect(lireMiseAJourOrdre({ statut: "confirme" })).toMatchObject({
      ok: false,
      erreur: "corps_invalide",
      details: { identifiant: expect.any(String) },
    });
    expect(lireMiseAJourOrdre({ statut: "echec", message: "" })).toMatchObject({ ok: false });
    expect(lireMiseAJourOrdre({ statut: "pris_en_charge", windmillJobId: "job-1" })).toEqual({
      ok: true,
      maj: { statut: "pris_en_charge", windmillJobId: "job-1" },
    });
    expect(lireMiseAJourOrdre({ statut: "en_attente" })).toMatchObject({ ok: false });
    expect(lireMiseAJourOrdre([])).toEqual({ ok: false, erreur: "corps_invalide" });
  });
});
