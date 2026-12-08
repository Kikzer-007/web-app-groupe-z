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
  EntiteCode,
  RoleAffectation,
  RoleCode,
} from "../src/generated/prisma/enums";

export const GRAINE_PAR_DEFAUT = 20_261_208;

export type CollaborateurFictif = {
  email: string;
  prenom: string;
  nom: string;
  role: RoleCode;
  actif: boolean;
};

export type ClientFictif = {
  numeroGroupe: string;
  type: ClientType;
  nom: string;
  statut: ClientStatut;
};

export type AffectationFictive = {
  emailCollaborateur: string;
  numeroGroupe: string;
  entite: EntiteCode;
  role: RoleAffectation;
};

export type JeuFictif = {
  collaborateurs: CollaborateurFictif[];
  clients: ClientFictif[];
  affectations: AffectationFictive[];
};

/** Entités visibles par chaque rôle (copie locale de la matrice du seed, sans la base). */
const ENTITES_PAR_ROLE: Record<RoleCode, EntiteCode[]> = {
  courtier: ["courtage"],
  fiduciaire: ["fiduciaire"],
  informaticien: ["informatique"],
  back_office: ["courtage", "fiduciaire", "informatique"],
  direction: ["courtage", "fiduciaire", "informatique"],
  administrateur: [],
};

/** Répartition des collaborateurs générés, en plus des six comptes fixes du serveur OIDC fictif. */
const REPARTITION_ROLES: ReadonlyArray<[RoleCode, number]> = [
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
  for (let i = 0; i < nombre; i++) {
    const type: ClientType = faker.number.int({ min: 1, max: 10 }) <= 6 ? "societe" : "personne";
    const nom =
      type === "societe"
        ? `${faker.company.name()} ${faker.helpers.arrayElement(["SA", "Sàrl", "SA", "Sàrl", "SNC", ""])}`.trim()
        : `${faker.person.firstName()} ${faker.person.lastName()}`;
    const statut = faker.helpers.weightedArrayElement<ClientStatut>([
      { value: "actif", weight: 7 },
      { value: "prospect", weight: 2 },
      { value: "inactif", weight: 1 },
    ]);
    clients.push({ numeroGroupe: `Z-${String(i + 1).padStart(6, "0")}`, type, nom, statut });
  }
  return clients;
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

/** Jeu complet, identique à chaque appel pour une même graine. */
export function genererJeuFictif(
  fixes: ReadonlyArray<Pick<CollaborateurFictif, "email" | "prenom" | "nom" | "role">>,
  options: { graine?: number; nombreClients?: number } = {},
): JeuFictif {
  faker.seed(options.graine ?? GRAINE_PAR_DEFAUT);
  const collaborateurs = genererCollaborateurs(fixes);
  const clients = genererClients(options.nombreClients ?? 60);
  const affectations = genererAffectations(collaborateurs, clients);
  return { collaborateurs, clients, affectations };
}
