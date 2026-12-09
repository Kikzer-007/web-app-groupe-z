import { describe, expect, it } from "vitest";
import { TYPES_EVENEMENT, TYPES_SAISISSABLES } from "@/lib/regles/evenements";
import { CODES_REGLES } from "@/lib/regles/parametres";
import {
  CHAMP_DATE_PAR_TYPE,
  CHAMPS_SAISIE,
  champsParametres,
  clesSchema,
  dateSurvenue,
  lireDonneesFormulaire,
  lireParametresFormulaire,
  resumerParametres,
  typesSaisissablesPour,
} from "@/lib/regles/saisie";

/** Phase 3, étape 3 : formulaires de saisie d'événement et de paramètres de règle. */

const formulaire = (valeurs: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(valeurs)) fd.set(k, v);
  return fd;
};

describe("champs de saisie d'un événement", () => {
  it("décrit exactement les champs du schéma de chaque type, et le champ de date existe", () => {
    for (const type of TYPES_EVENEMENT) {
      const decrits = CHAMPS_SAISIE[type].map((c) => c.nom);
      expect(decrits.slice().sort(), type).toEqual(clesSchema(type).sort());
      expect(new Set(decrits).size).toBe(decrits.length);
      const date = CHAMP_DATE_PAR_TYPE[type];
      if (date) expect(decrits, type).toContain(date);
    }
  });

  it("un fiduciaire signale les événements de paie et de comptabilité, pas ceux du courtage", () => {
    const fiduciaire = typesSaisissablesPour(["fiduciaire"]);
    expect(fiduciaire).toEqual([
      "salarie_entree",
      "salarie_sortie",
      "actif_immobilise",
      "chiffre_affaires_periode",
    ]);
    expect(typesSaisissablesPour(["informatique"])).toContain("audit_securite_realise");
    expect(typesSaisissablesPour([])).toEqual([]);
    // Les événements nés dans la web-app (société créée, mandat) ne se saisissent pas.
    expect(TYPES_SAISISSABLES).not.toContain("societe_creee");
  });

  it("lit le formulaire, convertit les dates suisses et ignore les champs vides", () => {
    const lu = lireDonneesFormulaire(
      "salarie_entree",
      formulaire({
        nom: " Anna Exemple ",
        dateEntree: "20.11.2026",
        matricule: "",
        nombreSalariesApres: "1",
      }),
    );
    expect(lu).toEqual({
      ok: true,
      donnees: { nom: "Anna Exemple", dateEntree: "2026-11-20", nombreSalariesApres: 1 },
    });
    const liste = lireDonneesFormulaire(
      "mandat_fiduciaire_nouveau",
      formulaire({ services: "comptabilite, salaires\nfiscalite" }),
    );
    expect(liste.ok && liste.donnees).toEqual({
      services: ["comptabilite", "salaires", "fiscalite"],
    });
    const invalide = lireDonneesFormulaire(
      "actif_immobilise",
      formulaire({ libelle: "Machine", valeur: "-5", dateAcquisition: "hier" }),
    );
    expect(invalide.ok).toBe(false);
    if (!invalide.ok)
      expect(Object.keys(invalide.erreurs).sort()).toEqual(["dateAcquisition", "valeur"]);
  });

  it("prend la date de l'événement dans son champ de date, sinon le jour donné", () => {
    const defaut = new Date("2026-12-09T10:00:00Z");
    expect(dateSurvenue("salarie_entree", { dateEntree: "2026-11-20" }, defaut).toISOString()).toBe(
      "2026-11-20T00:00:00.000Z",
    );
    expect(dateSurvenue("chiffre_affaires_periode", { periode: "2026" }, defaut)).toBe(defaut);
    expect(dateSurvenue("ticket_classe", {}, defaut)).toBe(defaut);
  });
});

describe("paramètres d'une règle", () => {
  it("chaque paramètre de chaque règle a un libellé et un type de champ", () => {
    for (const code of CODES_REGLES) {
      const champs = champsParametres(code);
      expect(champs.length, code).toBeGreaterThan(0);
      for (const c of champs) {
        expect(c.libelle, `${code}.${c.nom}`).not.toBe(c.nom);
      }
    }
    expect(champsParametres("actif_immobilise_assurance_bien")).toEqual([
      { nom: "seuilValeur", libelle: "Valeur minimale de l'actif", type: "nombre", unite: "CHF" },
      { nom: "service", libelle: "Service proposé (catalogue de l'entité cible)", type: "texte" },
    ]);
    expect(champsParametres("entree_salarie_poste_travail").map((c) => c.type)).toEqual([
      "nombre",
      "booleen",
      "priorite",
    ]);
  });

  it("lit le formulaire : nombres, listes à virgules, case à cocher absente = faux", () => {
    const lu = lireParametresFormulaire(
      "entree_salarie_poste_travail",
      formulaire({ code: "entree_salarie_poste_travail", joursAvant: "5", priorite: "haute" }),
    );
    expect(lu).toEqual({
      ok: true,
      parametres: { joursAvant: 5, exigerServiceInformatique: false, priorite: "haute" },
    });
    const liste = lireParametresFormulaire(
      "assurance_cyber_audit_securite",
      formulaire({ branches: "cyber, Cyber-risques", service: "securite" }),
    );
    expect(liste.ok && liste.parametres).toEqual({
      branches: ["cyber", "Cyber-risques"],
      service: "securite",
    });
    const vide = lireParametresFormulaire(
      "sinistre_important_alerte_fiduciaire",
      formulaire({ seuilMontant: "" }),
    );
    expect(vide.ok).toBe(false);
    if (!vide.ok) expect(Object.keys(vide.erreurs)).toEqual(["seuilMontant"]);
  });

  it("résume les paramètres avec leurs unités pour la liste des règles", () => {
    expect(
      resumerParametres("materiel_facture_immobilisation", {
        seuilMontant: 2000,
        delaiJours: 15,
        priorite: "normale",
      }),
    ).toBe(
      "Montant minimal : 2000 CHF · Délai de la tâche après l'événement : 15 jours · Priorité de la tâche : normale",
    );
    expect(resumerParametres("inconnue", { x: true, y: ["a", "b"] })).toBe("x : oui · y : a, b");
    expect(resumerParametres("inconnue", null)).toBe("");
  });
});
