import { describe, expect, it } from "vitest";
import { evaluerDoublons, saisieSuffisante, type FicheCandidate } from "@/lib/clients/doublons";
import {
  champsClient,
  erreursParChamp,
  lireFormulaireOuverture,
  schemaOuverture,
} from "@/lib/clients/schema-ouverture";

const societeValide = {
  type: "societe",
  raisonSociale: "Boulangerie Fictive SA",
  ide: "che 123 456 788",
  email: " Info@Boulangerie-Fictive.TEST ",
  telephone: "021 123 45 67",
  npa: "1003",
  localite: "Lausanne",
  pays: "ch",
  langue: "fr",
  entites: [{ entite: "fiduciaire", services: ["comptabilite", "salaires"] }],
  consentement: true,
};

describe("ouverture d'un client : schéma", () => {
  it("accepte une société et normalise IDE, e-mail, téléphone et pays", () => {
    const r = schemaOuverture.parse(societeValide);
    expect(r).toMatchObject({
      type: "societe",
      ide: "CHE-123.456.788",
      email: "info@boulangerie-fictive.test",
      telephone: "+41211234567",
      pays: "CH",
    });
    expect(champsClient(r)).toMatchObject({
      nom: "Boulangerie Fictive SA",
      ide: "CHE-123.456.788",
    });
  });

  it("refuse un IDE au chiffre de contrôle faux, une entité absente, un service inconnu", () => {
    const sansIde = schemaOuverture.safeParse({ ...societeValide, ide: "CHE-123.456.789" });
    expect(sansIde.success).toBe(false);
    if (!sansIde.success) expect(erreursParChamp(sansIde.error)).toHaveProperty("ide");
    const sansEntite = schemaOuverture.safeParse({ ...societeValide, entites: [] });
    expect(sansEntite.success).toBe(false);
    if (!sansEntite.success)
      expect(erreursParChamp(sansEntite.error).entites).toMatch(/au moins une entité/);
    const mauvaisService = schemaOuverture.safeParse({
      ...societeValide,
      entites: [{ entite: "courtage", services: ["comptabilite"] }],
    });
    expect(mauvaisService.success).toBe(false);
  });

  it("exige le consentement et, pour une personne, prénom et nom", () => {
    const sansConsentement = schemaOuverture.safeParse({ ...societeValide, consentement: false });
    expect(sansConsentement.success).toBe(false);
    if (!sansConsentement.success)
      expect(erreursParChamp(sansConsentement.error)).toHaveProperty("consentement");
    const personne = schemaOuverture.safeParse({
      type: "personne",
      prenom: "Jérôme",
      nomFamille: "Müller",
      dateNaissance: "1980-02-29",
      entites: [{ entite: "courtage", services: [] }],
      consentement: true,
    });
    expect(personne.success).toBe(true);
    if (personne.success) {
      expect(champsClient(personne.data)).toMatchObject({
        nom: "Jérôme Müller",
        dateNaissance: new Date("1980-02-29T00:00:00Z"),
      });
    }
    expect(
      schemaOuverture.safeParse({ ...personne.data, dateNaissance: "1981-02-29" }).success,
    ).toBe(false);
    expect(
      schemaOuverture.safeParse({ ...personne.data, dateNaissance: "2999-01-01" }).success,
    ).toBe(false);
  });

  it("lit un FormData (cases multiples pour les entités et services)", () => {
    const fd = new FormData();
    fd.set("type", "societe");
    fd.set("raisonSociale", "Boulangerie Fictive SA");
    fd.append("entites", "courtage");
    fd.append("entites", "fiduciaire");
    fd.append("services.courtage", "assurances_choses");
    fd.append("services.fiduciaire", "comptabilite");
    fd.append("services.fiduciaire", "salaires");
    fd.set("consentement", "on");
    fd.set("email", "");
    const lu = schemaOuverture.parse(lireFormulaireOuverture(fd));
    expect(lu.entites).toEqual([
      { entite: "courtage", services: ["assurances_choses"] },
      { entite: "fiduciaire", services: ["comptabilite", "salaires"] },
    ]);
    expect(lu.email).toBeUndefined();
    expect(lu.pays).toBe("CH");
  });
});

describe("ouverture d'un client : doublons", () => {
  const fiche = (partiel: Partial<FicheCandidate>): FicheCandidate => ({
    id: "c1",
    numeroGroupe: "Z-000001",
    nom: "Fiche",
    statut: "actif",
    ide: null,
    email: null,
    nomFamille: null,
    dateNaissance: null,
    raisonSociale: null,
    similariteRaisonSociale: null,
    ...partiel,
  });

  it("l'IDE identique est bloquant, l'e-mail identique ne l'est pas", () => {
    const r = evaluerDoublons(
      { type: "societe", ide: "CHE-123.456.788", email: "info@x.test", raisonSociale: "Autre" },
      [
        fiche({ id: "a", ide: "CHE-123.456.788" }),
        fiche({ id: "b", email: "INFO@x.test" }),
        fiche({ id: "c", ide: "CHE-999.999.996" }),
      ],
    );
    expect(r.map((c) => [c.id, c.bloquant, c.raisons])).toEqual([
      ["a", true, ["ide"]],
      ["b", false, ["email"]],
    ]);
  });

  it("personne : même nom (accents ignorés) et même date de naissance", () => {
    const r = evaluerDoublons(
      { type: "personne", nomFamille: "Muller", dateNaissance: "1980-02-29" },
      [
        fiche({ id: "a", nomFamille: "Müller", dateNaissance: "1980-02-29" }),
        fiche({ id: "b", nomFamille: "Müller", dateNaissance: "1981-02-28" }),
      ],
    );
    expect(r).toEqual([
      {
        id: "a",
        numeroGroupe: "Z-000001",
        nom: "Fiche",
        raisons: ["nom_date_naissance"],
        bloquant: false,
      },
    ]);
  });

  it("société : raison sociale similaire à 85 % au moins ; les fiches effacées sont ignorées", () => {
    const r = evaluerDoublons({ type: "societe", raisonSociale: "Boulangerie Fictive SA" }, [
      fiche({ id: "a", raisonSociale: "Boulangerie Fictive S.A.", similariteRaisonSociale: 0.9 }),
      fiche({ id: "b", raisonSociale: "Boucherie Fictive SA", similariteRaisonSociale: 0.6 }),
      fiche({
        id: "c",
        raisonSociale: "Boulangerie Fictive SA",
        similariteRaisonSociale: 1,
        statut: "efface",
      }),
    ]);
    expect(r.map((c) => c.id)).toEqual(["a"]);
  });

  it("sait quand la saisie suffit pour chercher", () => {
    expect(saisieSuffisante({ type: "personne", nomFamille: "Müller" })).toBe(false);
    expect(
      saisieSuffisante({ type: "personne", nomFamille: "Müller", dateNaissance: "1980-01-01" }),
    ).toBe(true);
    expect(saisieSuffisante({ type: "societe", raisonSociale: "AB" })).toBe(false);
    expect(saisieSuffisante({ type: "societe", raisonSociale: "ABC" })).toBe(true);
    expect(saisieSuffisante({ type: "societe", email: "a@b.test" })).toBe(true);
  });
});
