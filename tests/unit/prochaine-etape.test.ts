import { describe, expect, it } from "vitest";
import { prochaineEtape, type SituationClient } from "@/lib/clients/prochaine-etape";

const base: SituationClient = {
  clientId: "c1",
  type: "societe",
  consentement: { statut: "signe", version: 1, date: null, aRenouveler: false },
  peutGererConsentements: true,
  mandat: null,
  nbContacts: 1,
  peutGererContacts: true,
};

describe("prochaine étape de la fiche client", () => {
  it("rien à faire : pas de bandeau", () => {
    expect(prochaineEtape(base)).toBeNull();
  });
  it("le consentement passe avant tout", () => {
    const e = prochaineEtape({
      ...base,
      consentement: { statut: "aucun" },
      mandat: { id: "m1", numero: "M-1", manque: ["tva"] },
    });
    expect(e?.titre).toBe("Faire signer le consentement");
    expect(e?.action?.href).toBe("/clients/c1?onglet=consentements");
  });
  it("sans le droit de gérer les consentements, pas de bouton", () => {
    const e = prochaineEtape({
      ...base,
      consentement: { statut: "signe", version: 1, date: null, aRenouveler: true },
      peutGererConsentements: false,
    });
    expect(e?.titre).toBe("Faire renouveler le consentement");
    expect(e?.action).toBeNull();
  });
  it("puis le mandat à compléter, avec ce qui manque", () => {
    const e = prochaineEtape({
      ...base,
      mandat: { id: "m1", numero: "M-1", manque: ["tva", "logiciels"] },
    });
    expect(e).toEqual({
      titre: "Compléter le mandat M-1",
      detail: "Il manque : TVA, logiciels.",
      action: { libelle: "Compléter", href: "/mandats/m1" },
    });
  });
  it("puis un contact pour une société, pas pour une personne", () => {
    expect(prochaineEtape({ ...base, nbContacts: 0 })?.titre).toBe("Ajouter un contact");
    // Le lien ouvre directement la fenêtre « Nouveau contact ».
    expect(prochaineEtape({ ...base, nbContacts: 0 })?.action?.href).toBe(
      "/clients/c1?onglet=apercu&ajouter=contact#contacts",
    );
    expect(prochaineEtape({ ...base, nbContacts: 0, type: "personne" })).toBeNull();
    expect(prochaineEtape({ ...base, nbContacts: 0, peutGererContacts: false })).toBeNull();
  });
});
