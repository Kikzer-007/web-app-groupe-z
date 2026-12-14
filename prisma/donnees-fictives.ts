/**
 * Générateur de données fictives, déterministe (graine fixe), sans accès à la
 * base : testable unitairement et rejouable à l'identique.
 *
 * Aucune donnée réelle : noms, sociétés et adresses sont inventés par faker
 * (locale fr_CH), les e-mails utilisent le domaine réservé groupe-z.test.
 */
import { fakerFR_CH as faker } from "@faker-js/faker";
import type {
  ClientStatut,
  ClientType,
  CodeConsentement,
  ConsentementStatut,
  EntiteCode,
  FormeJuridique,
  Langue,
  RoleAffectation,
  Sexe,
  SourceEvenement,
  SystemeExterne,
  TypeEcheance,
  TypeEvenement,
  TypeLien,
} from "../src/generated/prisma/enums";
import type { CodeRoleDepart } from "../src/lib/authz/permissions";
import { fabriquerIde } from "../src/lib/clients/ide";
import { nomAffichage, normaliserTelephone } from "../src/lib/clients/normaliser";
import { SERVICES_PAR_ENTITE } from "../src/lib/clients/referentiels";
import {
  ENTITE_SOURCE_PAR_TYPE,
  SOURCE_ATTENDUE_PAR_TYPE,
  validerDonnees,
} from "../src/lib/regles/evenements";

export const GRAINE_PAR_DEFAUT = 20_261_208;

export type CollaborateurFictif = {
  email: string;
  prenom: string;
  nom: string;
  role: CodeRoleDepart;
  actif: boolean;
};

export type ClientFictif = {
  numeroGroupe: string;
  type: ClientType;
  nom: string;
  statut: ClientStatut;
  prenom: string | null;
  nomFamille: string | null;
  dateNaissance: Date | null;
  sexe: Sexe | null;
  raisonSociale: string | null;
  ide: string | null;
  formeJuridique: FormeJuridique | null;
  email: string | null;
  telephone: string | null;
  adresseRue: string | null;
  adresseNumero: string | null;
  npa: string | null;
  localite: string | null;
  pays: string;
  langue: Langue;
};

export type LienFictif = {
  numeroSource: string;
  numeroCible: string;
  type: TypeLien;
};

export type IdentifiantFictif = {
  numeroGroupe: string;
  systeme: SystemeExterne;
  identifiant: string;
  entite: EntiteCode | null;
};

export type ClientEntiteFictif = {
  numeroGroupe: string;
  entite: EntiteCode;
  statut: "souhaite" | "actif" | "termine";
  services: string[];
};

export type AffectationFictive = {
  emailCollaborateur: string;
  numeroGroupe: string;
  entite: EntiteCode;
  role: RoleAffectation;
};

export type ConsentementFictif = {
  numeroGroupe: string;
  code: CodeConsentement;
  statut: Extract<ConsentementStatut, "signe" | "refuse">;
  /** « AAAA-MM-JJ ». */
  date: string;
};

/** Événement métier fictif, tel qu'une synchronisation l'enverrait (phase 3). */
export type EvenementFictif = {
  numeroGroupe: string;
  type: TypeEvenement;
  entiteSource: EntiteCode;
  source: SourceEvenement;
  cleExterne: string;
  donnees: Record<string, unknown>;
  /** « AAAA-MM-JJ ». */
  survenuLe: string;
};

/** Échéance fictive d'une entité pour un client (phase 3, étape 5). */
export type EcheanceFictive = {
  numeroGroupe: string;
  entite: EntiteCode;
  type: TypeEcheance;
  libelle: string;
  /** « AAAA-MM-JJ ». */
  date: string;
  emailResponsable: string;
  /** Clé stable pour un seed idempotent. */
  reference: string;
};

export type JeuFictif = {
  collaborateurs: CollaborateurFictif[];
  clients: ClientFictif[];
  affectations: AffectationFictive[];
  clientEntites: ClientEntiteFictif[];
  liens: LienFictif[];
  identifiants: IdentifiantFictif[];
  consentements: ConsentementFictif[];
  evenements: EvenementFictif[];
  echeances: EcheanceFictive[];
};

/** Entités visibles par chaque rôle (copie locale de la matrice du seed, sans la base). */
const ENTITES_PAR_ROLE: Record<CodeRoleDepart, EntiteCode[]> = {
  courtier: ["courtage"],
  fiduciaire: ["fiduciaire"],
  informaticien: ["informatique"],
  back_office: ["courtage", "fiduciaire", "informatique"],
  direction: ["courtage", "fiduciaire", "informatique"],
  administrateur: [],
};

/** Répartition des collaborateurs générés, en plus des six comptes fixes du serveur OIDC fictif. */
const REPARTITION_ROLES: ReadonlyArray<[CodeRoleDepart, number]> = [
  ["courtier", 4],
  ["fiduciaire", 3],
  ["informaticien", 3],
  ["back_office", 1],
  ["direction", 1],
];

function normaliserEmail(prenom: string, nom: string): string {
  const sansAccents = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z]+/g, "-")
      .replace(/^-|-$/g, "");
  return `${sansAccents(prenom)}.${sansAccents(nom)}@groupe-z.test`;
}

export function genererCollaborateurs(
  fixes: ReadonlyArray<Pick<CollaborateurFictif, "email" | "prenom" | "nom" | "role">>,
): CollaborateurFictif[] {
  const resultat: CollaborateurFictif[] = fixes.map((c) => ({ ...c, actif: true }));
  const emails = new Set(resultat.map((c) => c.email));
  for (const [role, nombre] of REPARTITION_ROLES) {
    for (let i = 0; i < nombre; i++) {
      let prenom = faker.person.firstName();
      let nom = faker.person.lastName();
      let email = normaliserEmail(prenom, nom);
      while (emails.has(email)) {
        prenom = faker.person.firstName();
        nom = faker.person.lastName();
        email = normaliserEmail(prenom, nom);
      }
      emails.add(email);
      // Un collaborateur sur dix est inactif (parti, ou en attente d'activation).
      resultat.push({ email, prenom, nom, role, actif: faker.number.int({ min: 1, max: 10 }) > 1 });
    }
  }
  return resultat;
}

export function genererClients(nombre: number): ClientFictif[] {
  const clients: ClientFictif[] = [];
  const ides = new Set<string>();
  const emails = new Set<string>();
  for (let i = 0; i < nombre; i++) {
    const type: ClientType = faker.number.int({ min: 1, max: 10 }) <= 6 ? "societe" : "personne";
    const statut = faker.helpers.weightedArrayElement<ClientStatut>([
      { value: "actif", weight: 7 },
      { value: "prospect", weight: 2 },
      { value: "inactif", weight: 1 },
    ]);
    const commun = {
      numeroGroupe: `Z-${String(i + 1).padStart(6, "0")}`,
      type,
      statut,
      telephone: normaliserTelephone(faker.phone.number({ style: "national" })),
      adresseRue: faker.location.street(),
      adresseNumero: String(faker.number.int({ min: 1, max: 120 })),
      npa: faker.location.zipCode(),
      localite: faker.location.city(),
      pays: "CH",
      langue: faker.helpers.weightedArrayElement<Langue>([
        { value: "fr", weight: 8 },
        { value: "de", weight: 1 },
        { value: "it", weight: 0.5 },
        { value: "en", weight: 0.5 },
      ]),
    };
    if (type === "societe") {
      const formeJuridique = faker.helpers.arrayElement<FormeJuridique>([
        "sa",
        "sarl",
        "sa",
        "sarl",
        "snc",
        "entreprise_individuelle",
        "association",
      ]);
      const suffixe = { sa: " SA", sarl: " Sàrl", snc: " SNC" }[formeJuridique as string] ?? "";
      const raisonSociale = `${faker.company.name()}${suffixe}`;
      let ide: string | null = null;
      while (!ide || ides.has(ide)) {
        ide = fabriquerIde(String(faker.number.int({ min: 10_000_000, max: 49_999_999 })));
      }
      ides.add(ide);
      const domaine = `${
        raisonSociale
          .split(" ")[0]
          ?.toLowerCase()
          .replace(/[^a-z]/g, "") || "societe"
      }-fictif.test`;
      const email = `info@${domaine}`;
      clients.push({
        ...commun,
        nom: nomAffichage({ type, raisonSociale }),
        prenom: null,
        nomFamille: null,
        dateNaissance: null,
        sexe: null,
        raisonSociale,
        ide,
        formeJuridique,
        // Quelques sociétés sans e-mail, pour les écrans et les tests de doublons.
        email: emails.has(email) || faker.number.int({ min: 1, max: 8 }) === 1 ? null : email,
      });
      if (email) emails.add(email);
    } else {
      const sexe = faker.helpers.arrayElement<Sexe>(["femme", "homme"]);
      const prenom = faker.person.firstName(sexe === "femme" ? "female" : "male");
      const nomFamille = faker.person.lastName();
      const base = `${prenom}.${nomFamille}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z.]/g, "");
      let email = `${base}@exemple-fictif.test`;
      let n = 1;
      while (emails.has(email)) email = `${base}${++n}@exemple-fictif.test`;
      emails.add(email);
      clients.push({
        ...commun,
        nom: nomAffichage({ type, prenom, nomFamille }),
        prenom,
        nomFamille,
        dateNaissance: faker.date.birthdate({
          mode: "age",
          min: 20,
          max: 80,
          refDate: new Date("2026-12-08"),
        }),
        sexe,
        raisonSociale: null,
        ide: null,
        formeJuridique: null,
        email,
      });
    }
  }
  return clients;
}

/** Entités servant chaque client, déduites des affectations ; services tirés dans la liste de l'entité. */
export function genererClientEntites(
  clients: ReadonlyArray<ClientFictif>,
  affectations: ReadonlyArray<AffectationFictive>,
): ClientEntiteFictif[] {
  const resultat: ClientEntiteFictif[] = [];
  for (const client of clients) {
    const entites = [
      ...new Set(
        affectations.filter((a) => a.numeroGroupe === client.numeroGroupe).map((a) => a.entite),
      ),
    ];
    for (const entite of entites) {
      const catalogue = SERVICES_PAR_ENTITE[entite].map((s) => s.code);
      resultat.push({
        numeroGroupe: client.numeroGroupe,
        entite,
        statut:
          client.statut === "prospect"
            ? "souhaite"
            : client.statut === "inactif"
              ? "termine"
              : "actif",
        services: faker.helpers.arrayElements(catalogue, { min: 1, max: 2 }).sort(),
      });
    }
  }
  return resultat;
}

/** Liens : des personnes dirigent des sociétés, quelques couples, quelques filiales. */
export function genererLiens(clients: ReadonlyArray<ClientFictif>): LienFictif[] {
  const personnes = clients.filter((c) => c.type === "personne");
  const societes = clients.filter((c) => c.type === "societe");
  const liens: LienFictif[] = [];
  const cles = new Set<string>();
  const ajouter = (l: LienFictif) => {
    const cle = `${l.numeroSource}/${l.numeroCible}/${l.type}`;
    if (l.numeroSource !== l.numeroCible && !cles.has(cle)) {
      cles.add(cle);
      liens.push(l);
    }
  };
  for (const societe of societes) {
    if (faker.number.int({ min: 1, max: 3 }) !== 1) continue;
    const dirigeant = faker.helpers.arrayElement(personnes);
    if (dirigeant)
      ajouter({
        numeroSource: dirigeant.numeroGroupe,
        numeroCible: societe.numeroGroupe,
        type: "dirigeant",
      });
  }
  for (let i = 0; i + 1 < personnes.length; i += 7) {
    ajouter({
      numeroSource: personnes[i]!.numeroGroupe,
      numeroCible: personnes[i + 1]!.numeroGroupe,
      type: "conjoint",
    });
  }
  for (let i = 0; i + 1 < societes.length; i += 9) {
    ajouter({
      numeroSource: societes[i]!.numeroGroupe,
      numeroCible: societes[i + 1]!.numeroGroupe,
      type: "societe_mere",
    });
  }
  return liens;
}

/** Identifiants externes fictifs : la moitié des clients en ont un ou deux (saisie manuelle en phase 1). */
export function genererIdentifiants(
  clients: ReadonlyArray<ClientFictif>,
  clientEntites: ReadonlyArray<ClientEntiteFictif>,
): IdentifiantFictif[] {
  const systemeParEntite: Record<EntiteCode, SystemeExterne> = {
    courtage: "brokinsoft",
    fiduciaire: "abacus",
    informatique: "odoo",
  };
  const resultat: IdentifiantFictif[] = [];
  for (const client of clients) {
    if (faker.number.int({ min: 1, max: 2 }) === 1) continue;
    for (const ce of clientEntites.filter((c) => c.numeroGroupe === client.numeroGroupe)) {
      resultat.push({
        numeroGroupe: client.numeroGroupe,
        systeme: systemeParEntite[ce.entite],
        identifiant: String(faker.number.int({ min: 1000, max: 99999 })),
        entite: ce.entite,
      });
    }
  }
  // Unicité (systeme, identifiant).
  const vus = new Set<string>();
  return resultat.filter((i) => {
    const cle = `${i.systeme}/${i.identifiant}`;
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

export function genererAffectations(
  collaborateurs: ReadonlyArray<CollaborateurFictif>,
  clients: ReadonlyArray<ClientFictif>,
): AffectationFictive[] {
  const parEntite = (entite: EntiteCode) =>
    collaborateurs.filter(
      (c) =>
        c.actif &&
        ENTITES_PAR_ROLE[c.role].includes(entite) &&
        // La direction et le back-office suivent rarement des clients eux-mêmes.
        c.role !== "direction" &&
        c.role !== "administrateur",
    );
  const affectations: AffectationFictive[] = [];
  const toutes: EntiteCode[] = ["courtage", "fiduciaire", "informatique"];
  for (const client of clients) {
    // Un client est suivi par une à trois entités ; les sociétés plus souvent par plusieurs.
    const nombreEntites = faker.helpers.weightedArrayElement([
      { value: 1, weight: client.type === "societe" ? 4 : 8 },
      { value: 2, weight: client.type === "societe" ? 4 : 2 },
      { value: 3, weight: client.type === "societe" ? 2 : 0.5 },
    ]);
    const entites = faker.helpers.arrayElements(toutes, nombreEntites);
    for (const entite of entites) {
      const candidats = parEntite(entite);
      const [principal, second] = faker.helpers.arrayElements(candidats, 2);
      if (!principal) continue;
      affectations.push({
        emailCollaborateur: principal.email,
        numeroGroupe: client.numeroGroupe,
        entite,
        role: "conseiller_principal",
      });
      if (second && faker.number.int({ min: 1, max: 3 }) === 1) {
        affectations.push({
          emailCollaborateur: second.email,
          numeroGroupe: client.numeroGroupe,
          entite,
          role: faker.helpers.arrayElement<RoleAffectation>(["conseiller", "gestionnaire"]),
        });
      }
    }
  }
  return affectations;
}

/** « AAAA-MM-JJ » d'une date, en UTC. */
function jourIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Consentements : la plupart des clients actifs ont signé le partage
 * intra-groupe (condition de toute règle), quelques-uns l'ont refusé, les
 * autres n'ont rien signé. Les prospects et inactifs n'ont rien.
 */
export function genererConsentements(clients: ReadonlyArray<ClientFictif>): ConsentementFictif[] {
  const resultat: ConsentementFictif[] = [];
  for (const client of clients) {
    if (client.statut !== "actif") continue;
    const tirage = faker.number.int({ min: 1, max: 10 });
    if (tirage > 8) continue;
    resultat.push({
      numeroGroupe: client.numeroGroupe,
      code: "partage_intra_groupe",
      statut: tirage === 8 ? "refuse" : "signe",
      date: jourIso(
        faker.date.between({ from: "2026-01-05T00:00:00Z", to: "2026-11-30T00:00:00Z" }),
      ),
    });
    if (tirage <= 6) {
      resultat.push({
        numeroGroupe: client.numeroGroupe,
        code: "traitement_donnees",
        statut: "signe",
        date: jourIso(
          faker.date.between({ from: "2026-01-05T00:00:00Z", to: "2026-11-30T00:00:00Z" }),
        ),
      });
    }
  }
  return resultat;
}

/**
 * Événements métier : pour une partie des sociétés actives, un à trois
 * événements cohérents avec les entités qui les suivent, datés de 2026, tels
 * qu'Abacus, Brokinsoft, Odoo ou Zammad les enverraient. Chaque charge utile
 * passe le schéma zod de son type.
 */
export function genererEvenements(
  clients: ReadonlyArray<ClientFictif>,
  clientEntites: ReadonlyArray<ClientEntiteFictif>,
): EvenementFictif[] {
  const resultat: EvenementFictif[] = [];
  const parType: Record<EntiteCode, TypeEvenement[]> = {
    fiduciaire: [
      "salarie_entree",
      "salarie_sortie",
      "actif_immobilise",
      "chiffre_affaires_periode",
    ],
    courtage: ["sinistre_annonce", "prime_facturee", "assurance_souscrite", "assurance_renouvelee"],
    informatique: ["materiel_facture", "ticket_classe", "audit_securite_realise"],
  };
  let compteur = 0;
  for (const client of clients) {
    if (client.type !== "societe" || client.statut !== "actif") continue;
    if (faker.number.int({ min: 1, max: 2 }) === 2) continue;
    const entites = clientEntites
      .filter((ce) => ce.numeroGroupe === client.numeroGroupe && ce.statut === "actif")
      .map((ce) => ce.entite);
    if (entites.length === 0) continue;
    const nombre = faker.number.int({ min: 1, max: 3 });
    for (let i = 0; i < nombre; i++) {
      const entite = faker.helpers.arrayElement(entites);
      const type = faker.helpers.arrayElement(parType[entite]);
      const date = faker.date.between({ from: "2026-02-01T00:00:00Z", to: "2026-12-01T00:00:00Z" });
      const jour = jourIso(date);
      compteur += 1;
      const donnees = donneesFictives(type, jour);
      const validation = validerDonnees(type, donnees);
      if (!validation.ok) {
        throw new Error(
          `Événement fictif invalide (${type}) : ${JSON.stringify(validation.erreurs)}`,
        );
      }
      resultat.push({
        numeroGroupe: client.numeroGroupe,
        type,
        entiteSource: ENTITE_SOURCE_PAR_TYPE[type],
        source: SOURCE_ATTENDUE_PAR_TYPE[type],
        cleExterne: `fictif:${String(compteur).padStart(4, "0")}`,
        donnees: validation.donnees,
        survenuLe: jour,
      });
    }
  }
  return resultat;
}

function donneesFictives(type: TypeEvenement, jour: string): Record<string, unknown> {
  const montant = (min: number, max: number) =>
    faker.number.int({ min, max }) + faker.number.int({ min: 0, max: 99 }) / 100;
  switch (type) {
    case "salarie_entree":
      return {
        nom: `${faker.person.firstName()} ${faker.person.lastName()}`,
        matricule: String(faker.number.int({ min: 100, max: 999 })),
        dateEntree: jour,
        tauxActivite: faker.helpers.arrayElement([50, 80, 100]),
        nombreSalariesApres: faker.helpers.arrayElement([1, 2, 5, 12]),
      };
    case "salarie_sortie":
      return {
        nom: `${faker.person.firstName()} ${faker.person.lastName()}`,
        dateSortie: jour,
        nombreSalariesApres: faker.number.int({ min: 0, max: 11 }),
      };
    case "actif_immobilise":
      return {
        libelle: faker.helpers.arrayElement([
          "Véhicule de livraison",
          "Machine CNC",
          "Serveur de production",
          "Mobilier de bureau",
        ]),
        valeur: montant(1500, 90000),
        dateAcquisition: jour,
      };
    case "chiffre_affaires_periode": {
      const precedent = montant(200000, 900000);
      return {
        periode: jour.slice(0, 4),
        montant:
          Math.round(precedent * faker.helpers.arrayElement([0.95, 1.05, 1.25, 1.4]) * 100) / 100,
        montantPrecedent: precedent,
      };
    }
    case "sinistre_annonce":
      return {
        numeroSinistre: `S-${faker.number.int({ min: 10000, max: 99999 })}`,
        branche: faker.helpers.arrayElement(["choses", "RC", "véhicules", "cyber"]),
        dateSinistre: jour,
        montantAnnonce: montant(500, 80000),
      };
    case "prime_facturee":
      return {
        numeroPolice: `P-${faker.number.int({ min: 100000, max: 999999 })}`,
        assureur: faker.helpers.arrayElement(["Helvetia", "AXA", "Zurich", "Vaudoise", "Allianz"]),
        branche: faker.helpers.arrayElement(["choses", "RC", "LAA", "perte de gain"]),
        montant: montant(400, 25000),
        dateFacture: jour,
      };
    case "assurance_souscrite":
    case "assurance_renouvelee":
      return {
        numeroPolice: `P-${faker.number.int({ min: 100000, max: 999999 })}`,
        assureur: faker.helpers.arrayElement(["Helvetia", "AXA", "Zurich", "Vaudoise"]),
        branche: faker.helpers.arrayElement(["cyber", "choses", "RC"]),
        echeance: `${Number(jour.slice(0, 4)) + 1}-12-31`,
        primeAnnuelle: montant(800, 9000),
      };
    case "audit_securite_realise":
      return { date: jour, score: faker.number.int({ min: 35, max: 95 }) };
    case "materiel_facture":
      return {
        numeroFacture: `F-${faker.number.int({ min: 1000, max: 9999 })}`,
        montant: montant(600, 15000),
        dateFacture: jour,
        description: "Postes de travail et écrans",
        nombrePostes: faker.number.int({ min: 1, max: 8 }),
      };
    case "ticket_classe":
      return {
        numeroTicket: String(faker.number.int({ min: 20000, max: 29999 })),
        titre: faker.helpers.arrayElement([
          "Courriel de hameçonnage ouvert",
          "Poste lent",
          "Accès VPN",
          "Chiffrement suspect sur un partage",
        ]),
        classement: faker.helpers.arrayElement(["incident_securite", "demande", "incident"]),
        date: jour,
      };
    case "societe_creee":
    case "mandat_fiduciaire_nouveau":
      return {};
  }
}

/**
 * Échéances fictives : une à deux par relation active, dans les quatre mois
 * qui suivent le 09.12.2026, confiées au conseiller principal de l'entité.
 */
export function genererEcheances(
  clients: ReadonlyArray<ClientFictif>,
  clientEntites: ReadonlyArray<ClientEntiteFictif>,
  affectations: ReadonlyArray<AffectationFictive>,
): EcheanceFictive[] {
  const resultat: EcheanceFictive[] = [];
  const modeles: Record<EntiteCode, ReadonlyArray<[TypeEcheance, string]>> = {
    courtage: [
      ["echeance_police", "Échéance de la police ménage"],
      ["delai_resiliation", "Délai de résiliation LAMal complémentaire"],
      ["echeance_police", "Renouvellement de la police véhicule"],
    ],
    fiduciaire: [
      ["tva", "Décompte TVA du trimestre"],
      ["bouclement", "Bouclement de l'exercice"],
      ["declaration_fiscale", "Déclaration fiscale"],
    ],
    informatique: [
      ["renouvellement_contrat", "Renouvellement du contrat d'infogérance"],
      ["fin_contrat", "Fin du contrat Microsoft 365"],
    ],
  };
  let compteur = 0;
  for (const client of clients) {
    if (client.statut !== "actif") continue;
    for (const ce of clientEntites) {
      if (ce.numeroGroupe !== client.numeroGroupe || ce.statut !== "actif") continue;
      if (faker.number.int({ min: 1, max: 3 }) === 3) continue;
      const responsable = affectations.find(
        (a) =>
          a.numeroGroupe === client.numeroGroupe &&
          a.entite === ce.entite &&
          a.role === "conseiller_principal",
      );
      if (!responsable) continue;
      const nombre = faker.number.int({ min: 1, max: 2 });
      for (let i = 0; i < nombre; i++) {
        const [type, libelle] = faker.helpers.arrayElement(modeles[ce.entite]);
        const date = faker.date.between({
          from: "2026-12-10T00:00:00Z",
          to: "2027-04-10T00:00:00Z",
        });
        compteur += 1;
        resultat.push({
          numeroGroupe: client.numeroGroupe,
          entite: ce.entite,
          type,
          libelle,
          date: jourIso(date),
          emailResponsable: responsable.emailCollaborateur,
          reference: `seed:echeance:${compteur}`,
        });
      }
    }
  }
  return resultat;
}

/** Jeu complet, identique à chaque appel pour une même graine. */
export function genererJeuFictif(
  fixes: ReadonlyArray<Pick<CollaborateurFictif, "email" | "prenom" | "nom" | "role">>,
  options: { graine?: number; nombreClients?: number } = {},
): JeuFictif {
  faker.seed(options.graine ?? GRAINE_PAR_DEFAUT);
  const collaborateurs = genererCollaborateurs(fixes);
  const clients = genererClients(options.nombreClients ?? 60);
  const affectations = genererAffectations(collaborateurs, clients);
  const clientEntites = genererClientEntites(clients, affectations);
  const liens = genererLiens(clients);
  const identifiants = genererIdentifiants(clients, clientEntites);
  const consentements = genererConsentements(clients);
  const evenements = genererEvenements(clients, clientEntites);
  const echeances = genererEcheances(clients, clientEntites, affectations);
  return {
    collaborateurs,
    clients,
    affectations,
    clientEntites,
    liens,
    identifiants,
    consentements,
    evenements,
    echeances,
  };
}
