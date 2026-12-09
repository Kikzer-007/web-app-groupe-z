import { describe, expect, it } from "vitest";
import {
  cleSaisie,
  ENTITE_SOURCE_PAR_TYPE,
  LIBELLES_TYPE_EVENEMENT,
  resumerEvenement,
  SCHEMAS_DONNEES,
  SOURCE_ATTENDUE_PAR_TYPE,
  TYPES_EVENEMENT,
  TYPES_SAISISSABLES,
  validerDonnees,
} from "@/lib/regles/evenements";

/** Phase 3, étape 1 : schémas des événements métier (fonctions pures). */

describe("types d'événements", () => {
  it("chaque type a un libellé, une entité source, une source attendue et un schéma", () => {
    for (const t of TYPES_EVENEMENT) {
      expect(LIBELLES_TYPE_EVENEMENT[t]).toBeTruthy();
      expect(ENTITE_SOURCE_PAR_TYPE[t]).toBeTruthy();
      expect(SOURCE_ATTENDUE_PAR_TYPE[t]).toBeTruthy();
      expect(SCHEMAS_DONNEES[t]).toBeDefined();
    }
    expect(TYPES_EVENEMENT).toHaveLength(13);
  });

  it("les événements nés dans la web-app ne se saisissent pas à la main, sauf l'audit réalisé", () => {
    expect(TYPES_SAISISSABLES).not.toContain("societe_creee");
    expect(TYPES_SAISISSABLES).not.toContain("mandat_fiduciaire_nouveau");
    expect(TYPES_SAISISSABLES).toContain("audit_securite_realise");
    expect(TYPES_SAISISSABLES).toContain("salarie_entree");
  });
});

describe("validerDonnees", () => {
  it("accepte une entrée de salarié complète et normalise la date suisse", () => {
    const r = validerDonnees("salarie_entree", {
      nom: "  Anna Exemple ",
      dateEntree: "01.02.2026",
      tauxActivite: "80",
      nombreSalariesApres: "1",
      salaireAnnuel: "",
    });
    expect(r).toEqual({
      ok: true,
      donnees: {
        nom: "Anna Exemple",
        dateEntree: "2026-02-01",
        tauxActivite: 80,
        nombreSalariesApres: 1,
      },
    });
  });

  it("refuse une date invalide et un montant négatif, avec une erreur par champ", () => {
    const r = validerDonnees("actif_immobilise", {
      libelle: "Machine",
      valeur: -5,
      dateAcquisition: "31.02.2026",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.erreurs).sort()).toEqual(["dateAcquisition", "valeur"]);
      expect(r.erreurs["dateAcquisition"]).toBe("Date invalide (JJ.MM.AAAA)");
    }
  });

  it("exige les champs obligatoires de chaque type", () => {
    expect(validerDonnees("sinistre_annonce", {}).ok).toBe(false);
    expect(validerDonnees("ticket_classe", { numeroTicket: "123" }).ok).toBe(false);
    expect(
      validerDonnees("ticket_classe", { numeroTicket: "123", classement: "incident_securite" }).ok,
    ).toBe(true);
    expect(validerDonnees("assurance_souscrite", { branche: "cyber" }).ok).toBe(true);
    expect(validerDonnees("societe_creee", {}).ok).toBe(true);
    expect(validerDonnees("mandat_fiduciaire_nouveau", undefined)).toEqual({
      ok: true,
      donnees: { services: [] },
    });
  });

  it("refuse une URL de ticket malformée mais accepte une URL https", () => {
    const base = { numeroTicket: "1", classement: "demande" };
    expect(validerDonnees("ticket_classe", { ...base, url: "pas une url" }).ok).toBe(false);
    expect(validerDonnees("ticket_classe", { ...base, url: "https://zammad.test/t/1" }).ok).toBe(
      true,
    );
  });
});

describe("resumerEvenement", () => {
  it("décrit l'événement en français avec dates et montants suisses", () => {
    expect(
      resumerEvenement("salarie_entree", { nom: "Anna Exemple", dateEntree: "2026-02-01" }),
    ).toBe("Entrée de Anna Exemple le 01.02.2026");
    expect(resumerEvenement("actif_immobilise", { libelle: "Machine CNC", valeur: 12500 })).toBe(
      "Machine CNC (CHF 12'500.00)",
    );
    expect(
      resumerEvenement("ticket_classe", { numeroTicket: "20001", classement: "incident_securite" }),
    ).toBe("Ticket 20001 classé « incident_securite »");
    expect(resumerEvenement("mandat_fiduciaire_nouveau", { services: ["comptabilite"] })).toBe(
      "Nouveau mandat fiduciaire (comptabilite)",
    );
  });

  it("produit une clé de saisie préfixée", () => {
    expect(cleSaisie("abc")).toBe("saisie:abc");
  });
});
