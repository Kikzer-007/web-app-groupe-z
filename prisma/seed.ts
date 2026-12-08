/**
 * Données de référence et données fictives.
 *
 *   npm run db:seed            (développement, charge .env.local)
 *   tsx prisma/seed.ts         (tests, avec DATABASE_URL_MIGRATION dans l'environnement)
 *
 * - Référentiels (entités, rôles, rôle → entités) : idempotents, toujours chargés.
 * - Collaborateurs fictifs alignés sur les comptes du serveur OIDC fictif
 *   (scripts/oidc-mock.ts) : un par rôle, actifs.
 * - Données fictives déterministes (prisma/donnees-fictives.ts, faker fr_CH,
 *   graine fixe) : une douzaine de collaborateurs supplémentaires, clients
 *   (sociétés et personnes) et affectations par entité. Même résultat à chaque
 *   exécution ; les fiches existantes sont mises à jour, jamais dupliquées.
 * - Refuse de tourner en production. Aucune donnée réelle, jamais.
 *
 * Exécuté avec le rôle propriétaire (DATABASE_URL_MIGRATION) : hors RLS, mais
 * les triggers d'audit tracent tout avec l'acteur « systeme / seed ».
 */
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import type { EntiteCode, RoleCode } from "../src/generated/prisma/enums";
import { genererJeuFictif, type JeuFictif } from "./donnees-fictives";

if (process.env["NODE_ENV"] === "production" || process.env["APP_ENV"] === "production") {
  throw new Error("Le seed est interdit en production.");
}

const url = process.env["DATABASE_URL_MIGRATION"];
if (!url) {
  throw new Error("DATABASE_URL_MIGRATION est requis pour le seed.");
}

const pool = new Pool({ connectionString: url, max: 2 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

export const ENTITES: ReadonlyArray<{ code: EntiteCode; nom: string; couleur: string }> = [
  { code: "courtage", nom: "Courtage", couleur: "courtage" },
  { code: "fiduciaire", nom: "Fiduciaire", couleur: "fiduciaire" },
  { code: "informatique", nom: "Netzys", couleur: "informatique" },
];

export const ROLES: ReadonlyArray<{
  code: RoleCode;
  libelle: string;
  description: string;
  entites: EntiteCode[];
}> = [
  {
    code: "courtier",
    libelle: "Courtier",
    description: "Conseiller en assurances (courtage)",
    entites: ["courtage"],
  },
  {
    code: "fiduciaire",
    libelle: "Fiduciaire",
    description: "Collaborateur de la fiduciaire",
    entites: ["fiduciaire"],
  },
  {
    code: "informaticien",
    libelle: "Informaticien Netzys",
    description: "Technicien ou ingénieur Netzys",
    entites: ["informatique"],
  },
  {
    code: "back_office",
    libelle: "Back-office",
    description: "Administration des trois entités",
    entites: ["courtage", "fiduciaire", "informatique"],
  },
  {
    code: "direction",
    libelle: "Direction",
    description: "Direction du groupe, lecture transversale",
    entites: ["courtage", "fiduciaire", "informatique"],
  },
  {
    code: "administrateur",
    libelle: "Administrateur",
    description: "Administration technique, sans accès aux données clients",
    entites: [],
  },
];

/** Collaborateurs fictifs : mêmes e-mails que scripts/oidc-mock.ts. Domaine .test réservé (RFC 2606). */
export const COLLABORATEURS: ReadonlyArray<{
  email: string;
  prenom: string;
  nom: string;
  role: RoleCode;
}> = [
  { email: "courtier@groupe-z.test", prenom: "Claire", nom: "Courtier", role: "courtier" },
  { email: "fiduciaire@groupe-z.test", prenom: "Fabien", nom: "Fiduciaire", role: "fiduciaire" },
  {
    email: "informaticien@groupe-z.test",
    prenom: "Inès",
    nom: "Informaticienne",
    role: "informaticien",
  },
  { email: "backoffice@groupe-z.test", prenom: "Bastien", nom: "Backoffice", role: "back_office" },
  { email: "direction@groupe-z.test", prenom: "Dominique", nom: "Direction", role: "direction" },
  { email: "admin@groupe-z.test", prenom: "Alex", nom: "Admin", role: "administrateur" },
];

async function contexteSeed() {
  await prisma.$executeRaw`SELECT set_config('app.acteur_type', 'systeme', false), set_config('app.acteur_libelle', 'seed', false)`;
}

export async function chargerReferentiels() {
  const entites = new Map<EntiteCode, string>();
  for (const e of ENTITES) {
    const ligne = await prisma.entite.upsert({
      where: { code: e.code },
      update: { nom: e.nom, couleur: e.couleur },
      create: e,
    });
    entites.set(e.code, ligne.id);
  }
  const roles = new Map<RoleCode, string>();
  for (const r of ROLES) {
    const ligne = await prisma.role.upsert({
      where: { code: r.code },
      update: { libelle: r.libelle, description: r.description },
      create: { code: r.code, libelle: r.libelle, description: r.description },
    });
    roles.set(r.code, ligne.id);
    await prisma.roleEntite.deleteMany({ where: { roleId: ligne.id } });
    await prisma.roleEntite.createMany({
      data: r.entites.map((code) => ({ roleId: ligne.id, entiteId: entites.get(code)! })),
    });
  }
  return { entites, roles };
}

export async function chargerCollaborateurs(roles: Map<RoleCode, string>) {
  for (const c of COLLABORATEURS) {
    await prisma.utilisateur.upsert({
      where: { email: c.email },
      update: { prenom: c.prenom, nom: c.nom, roleId: roles.get(c.role), actif: true },
      create: {
        email: c.email,
        prenom: c.prenom,
        nom: c.nom,
        roleId: roles.get(c.role),
        actif: true,
      },
    });
  }
}

/** Collaborateurs générés, clients et affectations. Idempotent : upsert par clé naturelle. */
export async function chargerDonneesFictives(
  jeu: JeuFictif,
  roles: Map<RoleCode, string>,
  entites: Map<EntiteCode, string>,
) {
  const utilisateurs = new Map<string, string>();
  for (const c of jeu.collaborateurs) {
    const ligne = await prisma.utilisateur.upsert({
      where: { email: c.email },
      update: { prenom: c.prenom, nom: c.nom, roleId: roles.get(c.role), actif: c.actif },
      create: {
        email: c.email,
        prenom: c.prenom,
        nom: c.nom,
        roleId: roles.get(c.role),
        actif: c.actif,
      },
      select: { id: true, email: true },
    });
    utilisateurs.set(ligne.email, ligne.id);
  }
  const clients = new Map<string, string>();
  for (const c of jeu.clients) {
    const ligne = await prisma.client.upsert({
      where: { numeroGroupe: c.numeroGroupe },
      update: { type: c.type, nom: c.nom, statut: c.statut },
      create: c,
      select: { id: true, numeroGroupe: true },
    });
    clients.set(ligne.numeroGroupe, ligne.id);
  }
  // Les affectations des clients fictifs sont recalculées en bloc : jeu de référence, pas historique.
  await prisma.affectation.deleteMany({ where: { clientId: { in: [...clients.values()] } } });
  await prisma.affectation.createMany({
    data: jeu.affectations.map((a) => ({
      utilisateurId: utilisateurs.get(a.emailCollaborateur)!,
      clientId: clients.get(a.numeroGroupe)!,
      entiteId: entites.get(a.entite)!,
      role: a.role,
    })),
  });
}

export async function seed() {
  await contexteSeed();
  const { entites, roles } = await chargerReferentiels();
  await chargerCollaborateurs(roles);
  const jeu = genererJeuFictif(COLLABORATEURS);
  await chargerDonneesFictives(jeu, roles, entites);
  return jeu;
}

const lanceDirectement =
  process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js");
if (lanceDirectement) {
  seed()
    .then(async (jeu) => {
      console.warn(
        `Seed terminé : ${ENTITES.length} entités, ${ROLES.length} rôles, ${jeu.collaborateurs.length} collaborateurs, ${jeu.clients.length} clients, ${jeu.affectations.length} affectations.`,
      );
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
      await pool.end();
    });
}
