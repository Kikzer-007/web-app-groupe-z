import { describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import { CATALOGUE_REGLES, definitionRegle } from "@/lib/regles/catalogue";
import {
  ajouterJours,
  evaluer,
  libelleCorrespond,
  type ContexteEvaluation,
  type EvenementEvaluable,
  type RegleEvaluable,
} from "@/lib/regles/moteur";
import { CODES_REGLES, validerParametres } from "@/lib/regles/parametres";

/**
 * Phase 3, étape 2 : une condition et une action par règle du catalogue.
 * Pour chaque règle : déclenche, ne déclenche pas (seuil ou condition),
 * ignorée sans consentement. Le moteur est pur : pas de base ici.
 */

const AUJOURDHUI = new Date("2026-12-09T00:00:00Z");

function regle(code: string, parametres?: Record<string, unknown>): RegleEvaluable {
  const d = definitionRegle(code);
  if (!d) throw new Error(`Règle ${code} absente du catalogue`);
  return {
    code: d.code,
    libelle: d.libelle,
    typeEvenement: d.typeEvenement,
    action: d.action,
    entiteCible: d.entiteCible,
    parametres: parametres ?? d.parametres,
  };
}

function evenement(
  type: EvenementEvaluable["type"],
  donnees: Record<string, unknown>,
  survenuLe = "2026-11-15",
): EvenementEvaluable {
  return { type, donnees, survenuLe: new Date(`${survenuLe}T00:00:00Z`) };
}

function contexte(options: Partial<ContexteEvaluation> = {}): ContexteEvaluation {
  return {
    client: { nom: "Menuiserie Fictive Sàrl", type: "societe" },
    consentementPartage: true,
    servicesActifs: { fiduciaire: ["comptabilite", "salaires"], courtage: ["assurances_choses"] },
    evenementsAnterieurs: [],
    aujourdhui: AUJOURDHUI,
    ...options,
  };
}

const ENTREE = { nom: "Anna Exemple", dateEntree: "2026-11-20", nombreSalariesApres: 1 };

describe("paramètres des règles", () => {
  it("chaque règle du catalogue a un schéma de paramètres et des valeurs par défaut valides", () => {
    for (const r of CATALOGUE_REGLES) {
      expect(CODES_REGLES).toContain(r.code);
      const v = validerParametres(r.code as (typeof CODES_REGLES)[number], r.parametres);
      expect(v.ok, `${r.code} : ${JSON.stringify(v)}`).toBe(true);
    }
    expect(CODES_REGLES.length).toBe(CATALOGUE_REGLES.length);
  });

  it("refuse une valeur hors domaine avec une erreur par champ", () => {
    const v = validerParametres("actif_immobilise_assurance_bien", {
      seuilValeur: -1,
      service: "",
    });
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(Object.keys(v.erreurs).sort()).toEqual(["service", "seuilValeur"]);
    }
  });

  it("convertit les valeurs saisies en texte (formulaire) vers leur type", () => {
    const v = validerParametres("entree_salarie_poste_travail", {
      joursAvant: "5",
      exigerServiceInformatique: "true",
      priorite: "haute",
    });
    expect(v.ok && v.parametres).toEqual({
      joursAvant: 5,
      exigerServiceInformatique: true,
      priorite: "haute",
    });
  });
});

describe("garde-fous du moteur", () => {
  it("sans consentement partage intra-groupe, aucune règle ne produit rien", () => {
    const sans = contexte({ consentementPartage: false });
    for (const r of CATALOGUE_REGLES) {
      const d = evaluer(regle(r.code), evenement(r.typeEvenement, {}), sans);
      expect(d.statut, r.code).toBe("ignore_sans_consentement");
    }
  });

  it("refuse une règle inconnue, un type inattendu ou des paramètres invalides (erreur, pas silence)", () => {
    expect(
      evaluer(
        { ...regle("premier_salarie_assurances"), code: "inconnue" },
        evenement("salarie_entree", ENTREE),
        contexte(),
      ).statut,
    ).toBe("erreur");
    expect(
      evaluer(regle("premier_salarie_assurances"), evenement("salarie_sortie", ENTREE), contexte())
        .statut,
    ).toBe("erreur");
    const d = evaluer(
      regle("premier_salarie_assurances", { service: "" }),
      evenement("salarie_entree", ENTREE),
      contexte(),
    );
    expect(d.statut).toBe("erreur");
    expect(d.statut === "erreur" && d.message).toMatch(/Paramètres invalides/);
  });

  it("compare les libellés libres sans casse ni accents", () => {
    expect(libelleCorrespond("Cyber", ["cyber"])).toBe(true);
    expect(libelleCorrespond("Assurance cyber-risques", ["cyber"])).toBe(true);
    expect(libelleCorrespond("Incident de sécurité", ["incident_securite"])).toBe(false);
    expect(libelleCorrespond("incident_securite", ["incident_securite"])).toBe(true);
    expect(libelleCorrespond("RC entreprise", ["cyber"])).toBe(false);
    expect(libelleCorrespond("", ["cyber"])).toBe(false);
  });

  it("ajoute des jours en UTC sans dérive de fuseau", () => {
    expect(ajouterJours(new Date("2026-12-30T00:00:00Z"), 3).toISOString()).toBe(
      "2027-01-02T00:00:00.000Z",
    );
    expect(ajouterJours(new Date("2026-03-01T00:00:00Z"), -1).toISOString()).toBe(
      "2026-02-28T00:00:00.000Z",
    );
  });
});

describe("règle 1 : premier salarié → LAA, LPP, perte de gain", () => {
  it("crée trois opportunités de courtage pour le premier salarié", () => {
    const d = evaluer(
      regle("premier_salarie_assurances"),
      evenement("salarie_entree", ENTREE),
      contexte(),
    );
    expect(d.statut).toBe("cree");
    if (d.statut !== "cree") return;
    expect(d.resultats).toHaveLength(3);
    expect(d.resultats.map((r) => r.type === "opportunite" && r.titre)).toEqual([
      "LAA : premier salarié",
      "LPP : premier salarié",
      "Perte de gain maladie : premier salarié",
    ]);
    expect(d.resultats[0]).toMatchObject({ service: "assurances_personnes" });
    expect(d.resultats[0]?.type === "opportunite" && d.resultats[0].description).toContain(
      "20.11.2026",
    );
  });

  it("ne déclenche pas pour le deuxième salarié, ni s'il existe déjà une entrée antérieure", () => {
    expect(
      evaluer(
        regle("premier_salarie_assurances"),
        evenement("salarie_entree", { ...ENTREE, nombreSalariesApres: 2 }),
        contexte(),
      ).statut,
    ).toBe("ignore_condition");
    const sansEffectif = { nom: "Anna Exemple", dateEntree: "2026-11-20" };
    expect(
      evaluer(
        regle("premier_salarie_assurances"),
        evenement("salarie_entree", sansEffectif),
        contexte(),
      ).statut,
    ).toBe("cree");
    expect(
      evaluer(
        regle("premier_salarie_assurances"),
        evenement("salarie_entree", sansEffectif),
        contexte({
          evenementsAnterieurs: [
            evenement("salarie_entree", { nom: "Un Autre", dateEntree: "2025-01-01" }),
          ],
        }),
      ).statut,
    ).toBe("ignore_condition");
  });
});

describe("règle 2 : entrée ou sortie de salarié → annonce LPP et LAA", () => {
  it("crée la tâche d'annonce à J+10 après l'événement, pour l'entrée comme pour la sortie", () => {
    const entree = evaluer(
      regle("mouvement_salarie_annonce_lpp_laa"),
      evenement("salarie_entree", ENTREE),
      contexte(),
    );
    expect(entree.statut).toBe("cree");
    if (entree.statut !== "cree") return;
    expect(entree.resultats[0]).toMatchObject({
      type: "tache",
      titre: "Annonce LPP et LAA : entrée de Anna Exemple, 20.11.2026",
      priorite: "normale",
      echeance: new Date("2026-11-25T00:00:00Z"),
    });
    const sortie = evaluer(
      regle("sortie_salarie_annonce_lpp_laa", { delaiJours: 3, priorite: "haute" }),
      evenement("salarie_sortie", { nom: "Paul Exemple", dateSortie: "2026-12-31" }),
      contexte(),
    );
    expect(sortie.statut === "cree" && sortie.resultats[0]).toMatchObject({
      titre: "Annonce LPP et LAA : sortie de Paul Exemple, 31.12.2026",
      priorite: "haute",
      echeance: new Date("2026-11-18T00:00:00Z"),
    });
  });
});

describe("règle 3 : actif immobilisé → assurance du bien", () => {
  const ACTIF = {
    libelle: "Fraiseuse numérique",
    valeur: 12000,
    dateAcquisition: "2026-11-10",
    categorie: "Machines",
  };
  it("déclenche à partir du seuil, pas en dessous", () => {
    const d = evaluer(
      regle("actif_immobilise_assurance_bien"),
      evenement("actif_immobilise", ACTIF),
      contexte(),
    );
    expect(d.statut).toBe("cree");
    expect(d.statut === "cree" && d.resultats[0]).toMatchObject({
      type: "opportunite",
      service: "assurances_choses",
      titre: "Assurer Fraiseuse numérique",
    });
    expect(d.statut === "cree" && d.details).toEqual({ valeur: 12000, seuil: 5000 });
    const sous = evaluer(
      regle("actif_immobilise_assurance_bien"),
      evenement("actif_immobilise", { ...ACTIF, valeur: 4999.99 }),
      contexte(),
    );
    expect(sous.statut).toBe("ignore_condition");
    expect(sous.statut === "ignore_condition" && sous.message).toContain("CHF 4'999.99");
    const auSeuil = evaluer(
      regle("actif_immobilise_assurance_bien"),
      evenement("actif_immobilise", { ...ACTIF, valeur: 5000 }),
      contexte(),
    );
    expect(auSeuil.statut).toBe("cree");
  });
});

describe("règle 4 : hausse du chiffre d'affaires → revue des sommes assurées", () => {
  it("compare au montant précédent fourni, sinon au dernier événement de CA ; ignore sans comparaison", () => {
    const fourni = evaluer(
      regle("hausse_chiffre_affaires_sommes_assurees"),
      evenement("chiffre_affaires_periode", {
        periode: "2026",
        montant: 1_300_000,
        montantPrecedent: 1_000_000,
      }),
      contexte(),
    );
    expect(fourni.statut).toBe("cree");
    expect(fourni.statut === "cree" && fourni.details).toMatchObject({
      haussePourcent: 30,
      seuil: 20,
    });
    expect(fourni.statut === "cree" && fourni.resultats[0]).toMatchObject({
      type: "tache",
      titre: "Revue des sommes assurées : chiffre d'affaires 2026 en hausse de 30 %",
      echeance: new Date("2026-12-15T00:00:00Z"),
    });
    const anterieur = evaluer(
      regle("hausse_chiffre_affaires_sommes_assurees"),
      evenement("chiffre_affaires_periode", { periode: "2026", montant: 1_150_000 }),
      contexte({
        evenementsAnterieurs: [
          evenement(
            "chiffre_affaires_periode",
            { periode: "2025", montant: 1_000_000 },
            "2025-12-31",
          ),
        ],
      }),
    );
    expect(anterieur.statut).toBe("ignore_condition");
    expect(anterieur.statut === "ignore_condition" && anterieur.details).toMatchObject({
      haussePourcent: 15,
    });
    const seul = evaluer(
      regle("hausse_chiffre_affaires_sommes_assurees"),
      evenement("chiffre_affaires_periode", { periode: "2026", montant: 1 }),
      contexte(),
    );
    expect(seul.statut === "ignore_condition" && seul.message).toBe(
      "Aucune période de comparaison",
    );
  });
});

describe("règle 5 : sinistre important → alerte au fiduciaire", () => {
  it("alerte (tâche haute, échéance du jour) à partir du seuil", () => {
    const d = evaluer(
      regle("sinistre_important_alerte_fiduciaire"),
      evenement("sinistre_annonce", {
        dateSinistre: "2026-11-02",
        montantAnnonce: 45000,
        branche: "Incendie",
      }),
      contexte(),
    );
    expect(d.statut === "cree" && d.resultats[0]).toMatchObject({
      type: "tache",
      titre: "Alerte : sinistre important (CHF 45'000.00)",
      priorite: "haute",
      echeance: AUJOURDHUI,
    });
    expect(
      evaluer(
        regle("sinistre_important_alerte_fiduciaire"),
        evenement("sinistre_annonce", { dateSinistre: "2026-11-02", montantAnnonce: 19999 }),
        contexte(),
      ).statut,
    ).toBe("ignore_condition");
  });
});

describe("règle 6 : prime facturée → pièce comptable à valider", () => {
  const PRIME = {
    assureur: "Assureur Fictif SA",
    branche: "RC",
    montant: 1250,
    dateFacture: "2026-11-01",
    reference: "F-2026-77",
  };
  it("prépare une pièce comptable pour un client avec mandat comptabilité", () => {
    const d = evaluer(
      regle("prime_facturee_piece_comptable"),
      evenement("prime_facturee", PRIME),
      contexte(),
    );
    expect(d.statut === "cree" && d.resultats[0]).toEqual({
      type: "element_validation",
      libelle: "Prime Assureur Fictif SA RC",
      montant: 1250,
      compteDebit: "6300",
      compteCredit: "2000",
      codeTva: "exonere",
      date: "2026-11-01",
      reference: "F-2026-77",
    });
  });
  it("ignore un client sans mandat comptabilité, sauf si la règle ne l'exige pas", () => {
    const sans = contexte({ servicesActifs: { fiduciaire: ["fiscalite"] } });
    expect(
      evaluer(regle("prime_facturee_piece_comptable"), evenement("prime_facturee", PRIME), sans)
        .statut,
    ).toBe("ignore_condition");
    const souple = regle("prime_facturee_piece_comptable", {
      ...definitionRegle("prime_facturee_piece_comptable")!.parametres,
      exigerMandatComptabilite: false,
    });
    expect(evaluer(souple, evenement("prime_facturee", PRIME), sans).statut).toBe("cree");
  });
});

describe("règle 7 : société créée ou nouveau mandat → forfait Netzys", () => {
  it("propose le forfait sauf si le client est déjà suivi par Netzys", () => {
    const d = evaluer(
      regle("nouvelle_societe_forfait_netzys"),
      evenement("societe_creee", { raisonSociale: "Nouvelle Fictive SA" }),
      contexte(),
    );
    expect(d.statut === "cree" && d.resultats[0]).toMatchObject({
      type: "opportunite",
      service: "infogerance",
      titre: "Forfait informatique Netzys",
    });
    expect(
      d.statut === "cree" && d.resultats[0]?.type === "opportunite" && d.resultats[0].description,
    ).toContain("Nouvelle Fictive SA");
    const mandat = evaluer(
      regle("nouveau_mandat_forfait_netzys"),
      evenement("mandat_fiduciaire_nouveau", { services: ["comptabilite"] }),
      contexte(),
    );
    expect(mandat.statut).toBe("cree");
    const deja = contexte({ servicesActifs: { fiduciaire: ["comptabilite"], informatique: [] } });
    expect(
      evaluer(regle("nouvelle_societe_forfait_netzys"), evenement("societe_creee", {}), deja)
        .statut,
    ).toBe("ignore_condition");
  });
});

describe("règle 8 : entrée ou sortie de salarié → poste de travail, retrait des accès", () => {
  const AVEC_NETZYS = contexte({
    servicesActifs: { fiduciaire: ["salaires"], informatique: ["infogerance"] },
  });
  it("crée la tâche Netzys J-3 avant l'entrée et le jour de la sortie, pour un client avec service informatique", () => {
    const entree = evaluer(
      regle("entree_salarie_poste_travail"),
      evenement("salarie_entree", ENTREE),
      AVEC_NETZYS,
    );
    expect(entree.statut === "cree" && entree.resultats[0]).toMatchObject({
      titre: "Poste de travail et comptes pour Anna Exemple",
      priorite: "haute",
      echeance: new Date("2026-11-17T00:00:00Z"),
    });
    const sortie = evaluer(
      regle("sortie_salarie_retrait_acces"),
      evenement("salarie_sortie", { nom: "Anna Exemple", dateSortie: "2026-12-31" }),
      AVEC_NETZYS,
    );
    expect(sortie.statut === "cree" && sortie.resultats[0]).toMatchObject({
      titre: "Retrait des accès de Anna Exemple",
      echeance: new Date("2026-12-31T00:00:00Z"),
    });
  });
  it("ignore un client sans service informatique, sauf si la règle est ouverte à tous", () => {
    expect(
      evaluer(
        regle("entree_salarie_poste_travail"),
        evenement("salarie_entree", ENTREE),
        contexte(),
      ).statut,
    ).toBe("ignore_condition");
    const tous = regle("entree_salarie_poste_travail", {
      joursAvant: 3,
      exigerServiceInformatique: false,
      priorite: "normale",
    });
    expect(evaluer(tous, evenement("salarie_entree", ENTREE), contexte()).statut).toBe("cree");
  });
});

describe("règle 9 : assurance cyber souscrite ou renouvelée → audit de sécurité", () => {
  it("déclenche sur la branche cyber seulement", () => {
    const d = evaluer(
      regle("assurance_cyber_audit_securite"),
      evenement("assurance_souscrite", { branche: "Cyber", numeroPolice: "P-1" }),
      contexte(),
    );
    expect(d.statut === "cree" && d.resultats[0]).toMatchObject({
      type: "opportunite",
      service: "securite",
      titre: "Audit de sécurité",
    });
    expect(
      d.statut === "cree" && d.resultats[0]?.type === "opportunite" && d.resultats[0].description,
    ).toContain("police P-1");
    expect(
      evaluer(
        regle("assurance_cyber_audit_securite"),
        evenement("assurance_souscrite", { branche: "RC entreprise" }),
        contexte(),
      ).statut,
    ).toBe("ignore_condition");
    expect(
      evaluer(
        regle("assurance_cyber_renouvelee_audit_securite"),
        evenement("assurance_renouvelee", { branche: "cyber" }),
        contexte(),
      ).statut,
    ).toBe("cree");
  });
});

describe("règle 10 : audit de sécurité réalisé → assurance cyber", () => {
  it("propose toujours l'assurance cyber au courtier", () => {
    const d = evaluer(
      regle("audit_securite_assurance_cyber"),
      evenement("audit_securite_realise", {
        date: "2026-11-05",
        score: 62,
        resultat: "Sauvegardes à revoir.",
      }),
      contexte(),
    );
    expect(d.statut === "cree" && d.resultats[0]).toMatchObject({
      type: "opportunite",
      service: "assurances_choses",
      titre: "Assurance cyber",
    });
    expect(
      d.statut === "cree" && d.resultats[0]?.type === "opportunite" && d.resultats[0].description,
    ).toBe(
      "Audit de sécurité du 05.11.2026 (score 62/100). Sauvegardes à revoir. Proposer une assurance cyber.",
    );
  });
});

describe("règle 11 : matériel facturé → assurance choses (courtage) et immobilisation (fiduciaire)", () => {
  const MATERIEL = {
    numeroFacture: "FA-2026-0042",
    montant: 8400,
    dateFacture: "2026-11-12",
    description: "4 postes de travail",
  };
  it("crée les deux tâches à partir du seuil, avec le délai paramétré", () => {
    const courtage = evaluer(
      regle("materiel_facture_assurance_choses"),
      evenement("materiel_facture", MATERIEL),
      contexte(),
    );
    expect(courtage.statut === "cree" && courtage.resultats[0]).toMatchObject({
      type: "tache",
      titre: "Mise à jour de l'assurance choses : matériel facturé CHF 8'400.00",
      echeance: new Date("2026-11-30T00:00:00Z"),
    });
    const fiduciaire = evaluer(
      regle("materiel_facture_immobilisation"),
      evenement("materiel_facture", MATERIEL),
      contexte(),
    );
    expect(fiduciaire.statut === "cree" && fiduciaire.resultats[0]).toMatchObject({
      titre: "Immobilisation : matériel facturé CHF 8'400.00",
    });
    expect(
      fiduciaire.statut === "cree" &&
        fiduciaire.resultats[0]?.type === "tache" &&
        fiduciaire.resultats[0].description,
    ).toContain("Facture FA-2026-0042");
    expect(
      evaluer(
        regle("materiel_facture_immobilisation"),
        evenement("materiel_facture", { ...MATERIEL, montant: 1999 }),
        contexte(),
      ).statut,
    ).toBe("ignore_condition");
  });
});

describe("règle 12 : ticket incident de sécurité → alerte au courtier", () => {
  it("alerte sur le classement paramétré seulement", () => {
    const d = evaluer(
      regle("ticket_incident_securite_sinistre_cyber"),
      evenement("ticket_classe", {
        numeroTicket: "4711",
        titre: "Rançongiciel sur le serveur",
        classement: "incident_securite",
        url: "https://zammad.example/4711",
      }),
      contexte(),
    );
    expect(d.statut === "cree" && d.resultats[0]).toMatchObject({
      type: "tache",
      titre: "Alerte : incident de sécurité (ticket 4711)",
      priorite: "haute",
      echeance: AUJOURDHUI,
    });
    expect(
      d.statut === "cree" && d.resultats[0]?.type === "tache" && d.resultats[0].description,
    ).toContain("https://zammad.example/4711");
    expect(
      evaluer(
        regle("ticket_incident_securite_sinistre_cyber"),
        evenement("ticket_classe", { numeroTicket: "1", classement: "support" }),
        contexte(),
      ).statut,
    ).toBe("ignore_condition");
  });
});

describe("catalogue et moteur", () => {
  it("chaque règle produit le type de résultat annoncé par son action", () => {
    const base = contexte({
      servicesActifs: { fiduciaire: ["comptabilite"], informatique: ["infogerance"] },
    });
    const donnees: Record<string, Record<string, unknown>> = {
      salarie_entree: ENTREE,
      salarie_sortie: { nom: "X", dateSortie: "2026-11-20" },
      actif_immobilise: { libelle: "X", valeur: 10000, dateAcquisition: "2026-11-01" },
      chiffre_affaires_periode: { periode: "2026", montant: 200, montantPrecedent: 100 },
      sinistre_annonce: { dateSinistre: "2026-11-01", montantAnnonce: 50000 },
      prime_facturee: { montant: 100, dateFacture: "2026-11-01" },
      societe_creee: {},
      mandat_fiduciaire_nouveau: { services: [] },
      assurance_souscrite: { branche: "cyber" },
      assurance_renouvelee: { branche: "cyber" },
      audit_securite_realise: { date: "2026-11-01" },
      materiel_facture: { montant: 5000, dateFacture: "2026-11-01" },
      ticket_classe: { numeroTicket: "1", classement: "incident_securite" },
    };
    const attendu: Record<string, string> = {
      opportunite: "opportunite",
      tache: "tache",
      alerte: "tache",
      piece_validation: "element_validation",
    };
    for (const r of CATALOGUE_REGLES) {
      const ctx = r.code.includes("forfait_netzys") ? contexte() : base;
      const d = evaluer(
        regle(r.code),
        evenement(r.typeEvenement, donnees[r.typeEvenement] ?? {}),
        ctx,
      );
      expect(d.statut, r.code).toBe("cree");
      if (d.statut !== "cree") continue;
      expect(d.resultats.length).toBeGreaterThan(0);
      for (const res of d.resultats) {
        expect(res.type, r.code).toBe(attendu[r.action]);
        if (res.type === "tache" && r.action === "alerte") {
          expect(res.priorite).toBe("haute");
          expect(res.titre.startsWith("Alerte")).toBe(true);
        }
      }
      const cible: EntiteCode = r.entiteCible;
      expect(["courtage", "fiduciaire", "informatique"]).toContain(cible);
    }
  });
});
