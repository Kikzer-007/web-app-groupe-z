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
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import type {
  CodeConsentement,
  DocumentCategorie,
  EntiteCode,
  PointDepartConservation,
} from "../src/generated/prisma/enums";
import {
  PERIMETRES_DE_DEPART,
  permissionsDeDepart,
  type CodeRoleDepart,
} from "../src/lib/authz/permissions";
import { CATALOGUE_REGLES } from "../src/lib/regles/catalogue";
import { empreinteTexte } from "../src/lib/consentements/regles";
import { planifierRelances } from "../src/lib/echeances/regles";
import { RUBRIQUES_DEPART } from "../src/lib/dossier/regles";
import { genererJeuFictif, type JeuFictif } from "./donnees-fictives";
import { CORRESPONDANCE_FICTIVE } from "../src/lib/mandats/reprise";
import { joursFeriesVaud } from "../src/lib/capacite/regles";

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

/** Rôles de départ (rôles `systeme`) ; leurs permissions : ROLES_DE_DEPART. */
export const ROLES: ReadonlyArray<{
  code: CodeRoleDepart;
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
  role: CodeRoleDepart;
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

/** Textes de consentement, version 1. Contenu de travail, à faire valider par la direction avant mise en production. */
export const TEXTES_CONSENTEMENT: ReadonlyArray<{
  code: CodeConsentement;
  version: number;
  titre: string;
  contenu: string;
}> = [
  {
    code: "traitement_donnees",
    version: 1,
    titre: "Traitement des données personnelles",
    contenu:
      "## Traitement des données personnelles\n\nJe consens à ce que le groupe Z traite mes données personnelles " +
      "dans le cadre de la relation d'affaires, conformément à la loi fédérale sur la protection des données (nLPD). " +
      "Les données sont hébergées en Suisse et ne sont transmises à aucun tiers hors Suisse ou Union européenne sans mon accord écrit.",
  },
  {
    code: "partage_intra_groupe",
    version: 1,
    titre: "Partage des données entre les entités du groupe",
    contenu:
      "## Partage intra-groupe\n\nJ'autorise les entités du groupe Z (courtage, fiduciaire, informatique) à partager entre elles " +
      "les données nécessaires à la coordination de leurs services, dans la limite des besoins de chaque entité.",
  },
  {
    code: "communication",
    version: 1,
    titre: "Communications et informations",
    contenu:
      "## Communications\n\nJ'accepte de recevoir des informations du groupe Z sur ses services. Je peux retirer ce consentement à tout moment.",
  },
];

/** Durées de conservation par défaut (docs/questions.md Q15), modifiables par l'administrateur. */
export const DUREES_CONSERVATION: ReadonlyArray<{
  categorie: DocumentCategorie;
  dureeMois: number;
  baseLegale: string;
  pointDepart: PointDepartConservation;
}> = [
  {
    categorie: "comptable",
    dureeMois: 120,
    baseLegale: "CO art. 958f (10 ans dès la fin de l'exercice)",
    pointDepart: "date_document",
  },
  {
    categorie: "fiscal",
    dureeMois: 120,
    baseLegale: "CO art. 958f ; LIFD art. 126 (10 ans)",
    pointDepart: "date_document",
  },
  {
    categorie: "salaire",
    dureeMois: 120,
    baseLegale: "CO art. 958f ; RAVS art. 7 (10 ans)",
    pointDepart: "date_document",
  },
  {
    categorie: "contrat",
    dureeMois: 120,
    baseLegale: "CO art. 127 (prescription 10 ans après la fin du contrat)",
    pointDepart: "fin_relation",
  },
  {
    categorie: "police",
    dureeMois: 120,
    baseLegale: "LCA art. 46 ; CO art. 127 (10 ans après la fin de la police)",
    pointDepart: "fin_relation",
  },
  {
    categorie: "sante",
    dureeMois: 120,
    baseLegale: "LCA (prescription) ; nLPD art. 6 (10 ans après la fin de la relation)",
    pointDepart: "fin_relation",
  },
  {
    categorie: "identite",
    dureeMois: 12,
    baseLegale: "nLPD art. 6 (fin de la relation + 1 an)",
    pointDepart: "fin_relation",
  },
  {
    categorie: "correspondance",
    dureeMois: 12,
    baseLegale: "nLPD art. 6 (fin de la relation + 1 an)",
    pointDepart: "fin_relation",
  },
  {
    categorie: "consentement",
    dureeMois: 120,
    baseLegale: "nLPD (preuve du consentement, 10 ans)",
    pointDepart: "fin_relation",
  },
  {
    categorie: "autre",
    dureeMois: 12,
    baseLegale: "nLPD art. 6 (fin de la relation + 1 an)",
    pointDepart: "fin_relation",
  },
];

export async function chargerReferentielsPhase1() {
  for (const t of TEXTES_CONSENTEMENT) {
    await prisma.texteConsentement.upsert({
      where: { code_version: { code: t.code, version: t.version } },
      update: { titre: t.titre, contenu: t.contenu },
      create: { ...t, publieLe: new Date("2026-12-08"), actif: true },
    });
  }
  for (const d of DUREES_CONSERVATION) {
    await prisma.dureeConservation.upsert({
      where: { categorie: d.categorie },
      update: {},
      create: d,
    });
  }
}

/**
 * Phase 3 : règles d'automatisation de départ (upsert par code : la
 * définition est mise à jour, l'activation et les seuils réglés par la
 * direction sont conservés) et responsable par défaut de chaque entité (les
 * comptes fixes, Q31).
 */
export async function chargerReferentielsPhase3(entites: Map<EntiteCode, string>) {
  for (const r of CATALOGUE_REGLES) {
    const definition = {
      libelle: r.libelle,
      description: r.description,
      typeEvenement: r.typeEvenement,
      entiteSourceId: entites.get(r.entiteSource)!,
      entiteCibleId: entites.get(r.entiteCible)!,
      action: r.action,
      ordre: r.ordre,
    };
    await prisma.regle.upsert({
      where: { code: r.code },
      update: definition,
      create: {
        code: r.code,
        ...definition,
        parametres: r.parametres,
        active: r.activeParDefaut ?? true,
      },
    });
  }
  const responsables: Record<EntiteCode, string> = {
    courtage: "courtier@groupe-z.test",
    fiduciaire: "fiduciaire@groupe-z.test",
    informatique: "informaticien@groupe-z.test",
  };
  for (const [code, email] of Object.entries(responsables) as [EntiteCode, string][]) {
    const u = await prisma.utilisateur.findUnique({ where: { email }, select: { id: true } });
    await prisma.entite.update({
      where: { code },
      data: { responsableDefautId: u?.id ?? null },
    });
  }
}

/**
 * Dossier permanent (évolution du 14.12.2026) : liste de départ des pièces.
 * Une rubrique existante n'est pas modifiée : la direction tient la liste.
 */
export async function chargerRubriquesPermanentes() {
  for (const [i, r] of RUBRIQUES_DEPART.entries()) {
    await prisma.rubriquePermanente.upsert({
      where: { code: r.code },
      update: {},
      create: {
        code: r.code,
        libelle: r.libelle,
        description: r.description ?? null,
        categorieDocument: r.categorieDocument,
        ordre: (i + 1) * 10,
      },
    });
  }
}

/** Assureurs fictifs (aucun vrai nom de compagnie dans le dépôt). */
const ASSUREURS_FICTIFS = ["Helvetia Fictive", "Assurances du Lac", "Mutuelle Exemple"];
const TYPES_AFFILIATION_FICTIFS = [
  { type: "laa", taux: ["1.200", "0.450"] },
  { type: "indemnites_journalieres", taux: ["0.800", "0.800"] },
  { type: "allocations_familiales", taux: null },
  { type: "prevoyance_professionnelle", taux: ["5.000", "5.500"] },
] as const;

/**
 * Dossiers permanents fictifs pour les sociétés suivies par la fiduciaire :
 * déterministes (ordre des numéros groupe), régénérés à chaque seed. Une
 * affiliation sur trois est « externe » pour montrer la mise en avant.
 */
async function chargerDossiersPermanentsFictifs(
  jeu: JeuFictif,
  clients: Map<string, string>,
  entites: Map<EntiteCode, string>,
  auteurId: string,
) {
  const fiduciaire = new Set(
    jeu.clientEntites.filter((c) => c.entite === "fiduciaire").map((c) => c.numeroGroupe),
  );
  const societes = jeu.clients
    .filter((c) => c.type === "societe" && c.statut !== "efface" && fiduciaire.has(c.numeroGroupe))
    .map((c) => c.numeroGroupe)
    .toSorted()
    .slice(0, 8);
  const entiteId = entites.get("fiduciaire")!;
  const rubriques = await prisma.rubriquePermanente.findMany({
    where: { active: true },
    orderBy: { ordre: "asc" },
    select: { id: true },
  });
  for (const [i, numero] of societes.entries()) {
    const clientId = clients.get(numero);
    if (!clientId) continue;
    const suffixe = numero.replace(/\D/g, "");
    await prisma.donneesEntreprise.upsert({
      where: { clientId },
      update: {},
      create: {
        clientId,
        entiteId,
        numeroRc: `CH-550.0.${suffixe.slice(-3)}.${String(100 + i).padStart(3, "0")}-${i % 10}`,
        numeroRee: `9${suffixe.padStart(7, "0")}`,
        caisseCompensation: i % 2 === 0 ? "Caisse AVS fictive 1" : "Caisse AVS fictive 2",
        numeroMembreAvs: `${100 + i}.${suffixe.slice(-3)}`,
        communeTravail: ["Lausanne", "Fribourg", "Neuchâtel", "Sion"][i % 4]!,
        modifieParId: auteurId,
      },
    });
    await prisma.affiliationSociale.deleteMany({ where: { clientId } });
    for (const [j, a] of TYPES_AFFILIATION_FICTIFS.entries()) {
      const rang = i * TYPES_AFFILIATION_FICTIFS.length + j;
      await prisma.affiliationSociale.create({
        data: {
          clientId,
          entiteId,
          type: a.type,
          assureur: ASSUREURS_FICTIFS[rang % ASSUREURS_FICTIFS.length]!,
          numeroClient: `C-${suffixe}-${j + 1}`,
          numeroContrat: `K-${suffixe}${j + 1}`,
          tauxEmploye: a.taux?.[0] ?? null,
          tauxEmployeur: a.taux?.[1] ?? null,
          placement: rang % 3 === 0 ? "externe" : rang % 3 === 1 ? "groupe" : "inconnu",
          modifieParId: auteurId,
        },
      });
    }
    await prisma.piecePermanente.deleteMany({ where: { clientId } });
    for (const [k, rubrique] of rubriques.entries()) {
      const choix = (i + k) % 4;
      if (choix === 3) continue; // reste « à vérifier »
      await prisma.piecePermanente.create({
        data: {
          clientId,
          entiteId,
          rubriqueId: rubrique.id,
          statut: choix === 0 ? "fournie" : choix === 1 ? "manquante" : "non_concernee",
          modifieParId: auteurId,
        },
      });
    }
    // Accès en ligne fictifs (14.12.2026) : identifiant et liens, jamais de mot de passe.
    await prisma.acces.deleteMany({ where: { clientId } });
    const laa = await prisma.affiliationSociale.findFirst({
      where: { clientId, type: "laa" },
      select: { id: true },
    });
    await prisma.acces.createMany({
      data: [
        {
          clientId,
          entiteId,
          categorie: "assurance",
          libelle: "Portail LAA",
          identifiant: `laa-${suffixe}`,
          urlSite: "https://www.example.com/portail-laa",
          urlCoffre: `https://vault.bitwarden.eu/#/vault?itemId=00000000-0000-4000-8000-${suffixe.padStart(12, "0")}`,
          affiliationId: laa?.id ?? null,
          modifieParId: auteurId,
        },
        {
          clientId,
          entiteId,
          categorie: "avs_caisses",
          libelle: "Connect AVS",
          identifiant: `avs.${suffixe}@example.com`,
          urlSite: "https://www.example.com/connect-avs",
          modifieParId: auteurId,
        },
      ],
    });
  }
}

/** Accès internes fictifs du groupe (page « Accès du groupe »). */
async function chargerAccesGroupeFictifs(auteurId: string) {
  await prisma.acces.deleteMany({ where: { clientId: null } });
  await prisma.acces.createMany({
    data: (
      [
        {
          categorie: "logiciel",
          libelle: "Logiciel de comptabilité",
          identifiant: "admin@groupe-z.test",
        },
        { categorie: "fournisseur", libelle: "Fournisseur d'impression", identifiant: "groupe-z" },
        { categorie: "administration", libelle: "Portail fiscal (fictif)", identifiant: "GZ-0001" },
      ] as const
    ).map((a) => ({
      ...a,
      urlSite: "https://www.example.com",
      urlCoffre: "https://vault.bitwarden.eu/#/vault",
      modifieParId: auteurId,
    })),
  });
}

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
  const roles = new Map<CodeRoleDepart, string>();
  for (const r of ROLES) {
    const ligne = await prisma.role.upsert({
      where: { code: r.code },
      update: { libelle: r.libelle, description: r.description, systeme: true, actif: true },
      create: {
        code: r.code,
        libelle: r.libelle,
        description: r.description,
        systeme: true,
      },
    });
    roles.set(r.code, ligne.id);
    await prisma.roleEntite.deleteMany({ where: { roleId: ligne.id } });
    await prisma.roleEntite.createMany({
      data: r.entites.map((code) => ({ roleId: ligne.id, entiteId: entites.get(code)! })),
    });
    await prisma.rolePermission.deleteMany({ where: { roleId: ligne.id } });
    await prisma.rolePermission.createMany({
      data: permissionsDeDepart(r.code).map((permission) => ({ roleId: ligne.id, permission })),
    });
    await prisma.rolePerimetre.deleteMany({ where: { roleId: ligne.id } });
    await prisma.rolePerimetre.createMany({
      data: PERIMETRES_DE_DEPART[r.code].map((p) => ({ roleId: ligne.id, ...p })),
    });
  }
  return { entites, roles };
}

/** Donne à l'utilisateur exactement ce rôle de départ (idempotent). */
async function attribuerRoleUnique(utilisateurId: string, roleId: string | undefined) {
  await prisma.utilisateurRole.deleteMany({
    where: { utilisateurId, ...(roleId ? { roleId: { not: roleId } } : {}) },
  });
  if (roleId) {
    await prisma.utilisateurRole.upsert({
      where: { utilisateurId_roleId: { utilisateurId, roleId } },
      update: {},
      create: { utilisateurId, roleId, motif: "Données de démonstration" },
    });
  }
}

export async function chargerCollaborateurs(roles: Map<CodeRoleDepart, string>) {
  for (const c of COLLABORATEURS) {
    const ligne = await prisma.utilisateur.upsert({
      where: { email: c.email },
      update: { prenom: c.prenom, nom: c.nom, actif: true },
      create: { email: c.email, prenom: c.prenom, nom: c.nom, actif: true },
      select: { id: true },
    });
    await attribuerRoleUnique(ligne.id, roles.get(c.role));
  }
  // Super-administrateur fictif (FMS lot 0, étape 0.4) : le statut, sans rôle.
  // Le seed tourne avec le rôle de migration, seul autorisé à poser le statut.
  const superAdmin = {
    prenom: SUPER_ADMIN_FICTIF.prenom,
    nom: SUPER_ADMIN_FICTIF.nom,
    actif: true,
    superAdmin: true,
    superAdminMotif: "Données de démonstration",
  };
  await prisma.utilisateur.upsert({
    where: { email: SUPER_ADMIN_FICTIF.email },
    update: superAdmin,
    create: { email: SUPER_ADMIN_FICTIF.email, ...superAdmin },
  });
}

/** Compte fictif du serveur OIDC de développement doté du statut de super-administrateur. */
export const SUPER_ADMIN_FICTIF = {
  email: "superadmin@groupe-z.test",
  prenom: "Sam",
  nom: "Super",
} as const;

/** Collaborateurs générés, clients et affectations. Idempotent : upsert par clé naturelle. */
export async function chargerDonneesFictives(
  jeu: JeuFictif,
  roles: Map<CodeRoleDepart, string>,
  entites: Map<EntiteCode, string>,
) {
  const utilisateurs = new Map<string, string>();
  for (const c of jeu.collaborateurs) {
    const ligne = await prisma.utilisateur.upsert({
      where: { email: c.email },
      update: { prenom: c.prenom, nom: c.nom, actif: c.actif },
      create: { email: c.email, prenom: c.prenom, nom: c.nom, actif: c.actif },
      select: { id: true, email: true },
    });
    await attribuerRoleUnique(ligne.id, roles.get(c.role));
    utilisateurs.set(ligne.email, ligne.id);
  }
  // Un client effacé le reste (déclencheur de l'étape 5.3) ; le client fictif
  // que le test nLPD de bout en bout efface est rétabli ici, puis l'upsert le
  // remet tel que le jeu le décrit (statut à nouveau déduit des services).
  const numeros = jeu.clients.map((c) => c.numeroGroupe);
  await prisma.$transaction([
    prisma.$executeRawUnsafe("ALTER TABLE client DISABLE TRIGGER client_statut_deduit"),
    prisma.$executeRaw`UPDATE client SET statut = 'prospect' WHERE statut = 'efface' AND numero_groupe = ANY(${numeros})`,
    prisma.$executeRawUnsafe("ALTER TABLE client ENABLE TRIGGER client_statut_deduit"),
  ]);
  const clients = new Map<string, string>();
  for (const c of jeu.clients) {
    const { numeroGroupe, ...champs } = c;
    const ligne = await prisma.client.upsert({
      where: { numeroGroupe },
      update: champs,
      create: c,
      select: { id: true, numeroGroupe: true },
    });
    clients.set(ligne.numeroGroupe, ligne.id);
  }
  // La séquence des numéros groupe reprend après les données fictives.
  await prisma.$executeRawUnsafe(
    `SELECT setval('client_numero_groupe_seq', coalesce((SELECT max(n) FROM (SELECT substring(numero_groupe FROM '^Z-(\\d+)$')::bigint AS n FROM client UNION ALL SELECT substring(numero_reserve FROM '^Z-(\\d+)$')::bigint FROM prospect) numeros), 0) + 1, false)`,
  );
  for (const ce of jeu.clientEntites) {
    await prisma.clientEntite.upsert({
      where: {
        clientId_entiteId: {
          clientId: clients.get(ce.numeroGroupe)!,
          entiteId: entites.get(ce.entite)!,
        },
      },
      update: { statut: ce.statut, services: ce.services },
      create: {
        clientId: clients.get(ce.numeroGroupe)!,
        entiteId: entites.get(ce.entite)!,
        statut: ce.statut,
        services: ce.services,
        depuis: new Date("2025-01-01"),
      },
    });
  }
  for (const l of jeu.liens) {
    await prisma.clientLien.upsert({
      where: {
        clientSourceId_clientCibleId_type: {
          clientSourceId: clients.get(l.numeroSource)!,
          clientCibleId: clients.get(l.numeroCible)!,
          type: l.type,
        },
      },
      update: {},
      create: {
        clientSourceId: clients.get(l.numeroSource)!,
        clientCibleId: clients.get(l.numeroCible)!,
        type: l.type,
      },
    });
  }
  for (const i of jeu.identifiants) {
    await prisma.identifiantExterne.upsert({
      where: { systeme_identifiant: { systeme: i.systeme, identifiant: i.identifiant } },
      update: { clientId: clients.get(i.numeroGroupe)! },
      create: {
        clientId: clients.get(i.numeroGroupe)!,
        systeme: i.systeme,
        identifiant: i.identifiant,
        entiteId: i.entite ? entites.get(i.entite) : null,
      },
    });
  }
  // Consentements fictifs (phase 3 : condition des règles). Un seul par client et texte.
  const textes = await prisma.texteConsentement.findMany({
    where: { actif: true },
    select: { id: true, code: true, contenu: true },
  });
  for (const c of jeu.consentements) {
    const texte = textes.find((t) => t.code === c.code);
    const clientId = clients.get(c.numeroGroupe);
    if (!texte || !clientId) continue;
    const existant = await prisma.consentement.findFirst({
      where: { clientId, texteId: texte.id },
      select: { id: true },
    });
    const date = new Date(`${c.date}T00:00:00Z`);
    const champs = {
      statut: c.statut,
      empreinteTexte: empreinteTexte(texte.contenu),
      imprimeLe: date,
      signeLe: c.statut === "signe" ? date : null,
      refuseLe: c.statut === "refuse" ? date : null,
    };
    if (existant) {
      await prisma.consentement.update({ where: { id: existant.id }, data: champs });
    } else {
      await prisma.consentement.create({ data: { clientId, texteId: texte.id, ...champs } });
    }
  }
  // Événements métier fictifs (phase 3), à traiter par le moteur de règles.
  for (const e of jeu.evenements) {
    const clientId = clients.get(e.numeroGroupe);
    if (!clientId) continue;
    await prisma.evenementMetier.upsert({
      where: { source_cleExterne: { source: e.source, cleExterne: e.cleExterne } },
      update: { donnees: e.donnees as object, survenuLe: new Date(`${e.survenuLe}T00:00:00Z`) },
      create: {
        clientId,
        type: e.type,
        entiteSourceId: entites.get(e.entiteSource)!,
        source: e.source,
        cleExterne: e.cleExterne,
        donnees: e.donnees as object,
        survenuLe: new Date(`${e.survenuLe}T00:00:00Z`),
      },
    });
  }
  // Échéances fictives (phase 3, étape 5) avec leurs relances, idempotentes par référence.
  const aujourdhui = new Date();
  for (const e of jeu.echeances) {
    const clientId = clients.get(e.numeroGroupe);
    const responsableId = utilisateurs.get(e.emailResponsable);
    if (!clientId || !responsableId) continue;
    const date = new Date(`${e.date}T00:00:00Z`);
    const existante = await prisma.echeance.findFirst({
      where: { referenceExterne: e.reference },
      select: { id: true },
    });
    if (existante) {
      await prisma.echeance.update({
        where: { id: existante.id },
        data: { libelle: e.libelle, type: e.type, date, responsableId },
      });
      continue;
    }
    await prisma.echeance.create({
      data: {
        clientId,
        entiteId: entites.get(e.entite)!,
        type: e.type,
        libelle: e.libelle,
        date,
        source: "manuelle",
        referenceExterne: e.reference,
        responsableId,
        relances: {
          create: planifierRelances(
            { date, relancesClient: true, relancesCollaborateur: true },
            aujourdhui,
          ),
        },
      },
    });
  }
  await chargerDossiersPermanentsFictifs(
    jeu,
    clients,
    entites,
    utilisateurs.get("fiduciaire@groupe-z.test")!,
  );
  await chargerAccesGroupeFictifs(utilisateurs.get("fiduciaire@groupe-z.test")!);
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

/**
 * Équipes et prestations fictives (FMS lot 0, étape 0.6) : les listes réelles
 * restent à fournir (L0-2, L0-3) et se saisissent à l'écran Référentiels. Une
 * ligne existante n'est pas modifiée.
 */
const EQUIPES_FICTIVES: readonly { entite: EntiteCode; libelle: string; responsable: string }[] = [
  { entite: "courtage", libelle: "Courtage particuliers", responsable: "courtier@groupe-z.test" },
  { entite: "courtage", libelle: "Courtage entreprises", responsable: "direction@groupe-z.test" },
  { entite: "fiduciaire", libelle: "Comptabilité PME", responsable: "fiduciaire@groupe-z.test" },
  { entite: "fiduciaire", libelle: "Fiscalité", responsable: "fiduciaire@groupe-z.test" },
  { entite: "informatique", libelle: "Infogérance", responsable: "informaticien@groupe-z.test" },
];

const PRESTATIONS_FICTIVES: readonly {
  code: string;
  libelle: string;
  entite: EntiteCode;
  unite: "heure" | "forfait";
  tarif: string | null;
  famille?: string;
  periodicite?: "mensuelle" | "trimestrielle" | "semestrielle" | "annuelle";
}[] = [
  {
    code: "comptabilite",
    famille: "Comptabilité",
    periodicite: "mensuelle",
    libelle: "Tenue de comptabilité",
    entite: "fiduciaire",
    unite: "heure",
    tarif: "140",
  },
  {
    code: "bouclement",
    famille: "Comptabilité",
    periodicite: "annuelle",
    libelle: "Bouclement annuel",
    entite: "fiduciaire",
    unite: "heure",
    tarif: "160",
  },
  {
    code: "declaration_pp",
    famille: "Fiscalité",
    periodicite: "annuelle",
    libelle: "Déclaration d'impôt (personne physique)",
    entite: "fiduciaire",
    unite: "forfait",
    tarif: null,
  },
  {
    code: "salaires",
    famille: "Salaires",
    periodicite: "mensuelle",
    libelle: "Gestion des salaires",
    entite: "fiduciaire",
    unite: "heure",
    tarif: "130",
  },
  {
    code: "revision",
    famille: "Révision",
    periodicite: "annuelle",
    libelle: "Révision",
    entite: "fiduciaire",
    unite: "heure",
    tarif: "180",
  },
  {
    code: "conseil_fiscal",
    famille: "Fiscalité",
    libelle: "Conseil fiscal",
    entite: "fiduciaire",
    unite: "heure",
    tarif: "200",
  },
  {
    code: "analyse_assurances",
    famille: "Conseil",
    libelle: "Analyse du portefeuille d'assurances",
    entite: "courtage",
    unite: "heure",
    tarif: "150",
  },
  {
    code: "infogerance",
    famille: "Exploitation",
    periodicite: "mensuelle",
    libelle: "Infogérance",
    entite: "informatique",
    unite: "heure",
    tarif: "150",
  },
  {
    code: "developpement",
    famille: "Projets",
    libelle: "Développement sur mesure",
    entite: "informatique",
    unite: "heure",
    tarif: "160",
  },
];

export async function chargerEquipesPrestationsFictives(entites: Map<EntiteCode, string>) {
  for (const e of EQUIPES_FICTIVES) {
    const responsable = await prisma.utilisateur.findUnique({
      where: { email: e.responsable },
      select: { id: true },
    });
    const entiteId = entites.get(e.entite)!;
    await prisma.equipe.upsert({
      where: { entiteId_libelle: { entiteId, libelle: e.libelle } },
      update: {},
      create: { entiteId, libelle: e.libelle, responsableId: responsable?.id ?? null },
    });
  }
  for (const [i, p] of PRESTATIONS_FICTIVES.entries()) {
    await prisma.prestation.upsert({
      where: { code: p.code },
      update: {},
      create: {
        code: p.code,
        libelle: p.libelle,
        entiteId: entites.get(p.entite)!,
        unite: p.unite,
        tarifHoraireVente: p.tarif,
        ordre: (i + 1) * 10,
        famille: p.famille ?? null,
        periodicite: p.periodicite ?? null,
      },
    });
    // Bases créées avant le catalogue : famille et périodicité complétées si vides.
    await prisma.prestation.updateMany({
      where: { code: p.code, famille: null },
      data: { famille: p.famille ?? null, periodicite: p.periodicite ?? null },
    });
  }
}

/**
 * Fiches collaborateurs fictives (FMS lot 0, étape 0.7) : fonctions, équipes,
 * contrats, une absence pour maladie (visibilité du motif), coûts horaires et
 * compétences. Les fiches elles-mêmes sont créées par trigger ; une donnée déjà
 * saisie n'est pas remplacée.
 */
const FICHES_FICTIVES: readonly {
  email: string;
  fonction: string;
  equipe: string;
  superieur?: string;
  taux: number;
  cout?: string;
}[] = [
  {
    email: "courtier@groupe-z.test",
    fonction: "Courtière",
    equipe: "Courtage particuliers",
    superieur: "direction@groupe-z.test",
    taux: 100,
    cout: "95",
  },
  {
    email: "tomas.hottinguer@groupe-z.test",
    fonction: "Courtier",
    equipe: "Courtage particuliers",
    superieur: "courtier@groupe-z.test",
    taux: 80,
  },
  {
    email: "fiduciaire@groupe-z.test",
    fonction: "Expert-comptable",
    equipe: "Comptabilité PME",
    superieur: "direction@groupe-z.test",
    taux: 100,
    cout: "110",
  },
  {
    email: "lucas.beyeler@groupe-z.test",
    fonction: "Comptable",
    equipe: "Comptabilité PME",
    superieur: "fiduciaire@groupe-z.test",
    taux: 60,
    cout: "78",
  },
  {
    email: "theo.choquart@groupe-z.test",
    fonction: "Comptable",
    equipe: "Comptabilité PME",
    superieur: "fiduciaire@groupe-z.test",
    taux: 100,
  },
  {
    email: "informaticien@groupe-z.test",
    fonction: "Ingénieure système",
    equipe: "Infogérance",
    taux: 100,
  },
];

const COMPETENCES_FICTIVES: readonly { email: string; prestation: string; niveau: string }[] = [
  { email: "fiduciaire@groupe-z.test", prestation: "comptabilite", niveau: "peut_controler" },
  { email: "fiduciaire@groupe-z.test", prestation: "revision", niveau: "autonome" },
  { email: "lucas.beyeler@groupe-z.test", prestation: "comptabilite", niveau: "autonome" },
  { email: "lucas.beyeler@groupe-z.test", prestation: "salaires", niveau: "en_formation" },
  { email: "theo.choquart@groupe-z.test", prestation: "comptabilite", niveau: "avec_supervision" },
  { email: "theo.choquart@groupe-z.test", prestation: "declaration_pp", niveau: "autonome" },
];

export async function chargerCollaborateursFictifs() {
  const jour = (decalage: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + decalage);
    return d;
  };
  const ficheDe = async (email: string) =>
    prisma.collaborateur.findFirst({ where: { utilisateur: { email } }, select: { id: true } });
  const idDe = async (email?: string) =>
    email
      ? ((await prisma.utilisateur.findUnique({ where: { email }, select: { id: true } }))?.id ??
        null)
      : null;
  for (const f of FICHES_FICTIVES) {
    const fiche = await ficheDe(f.email);
    if (!fiche) {
      continue;
    }
    const equipe = await prisma.equipe.findFirst({
      where: { libelle: f.equipe },
      select: { id: true },
    });
    await prisma.collaborateur.update({
      where: { id: fiche.id },
      data: {
        fonction: f.fonction,
        equipeId: equipe?.id ?? null,
        superieurId: await idDe(f.superieur),
      },
    });
    if ((await prisma.collaborateurContrat.count({ where: { collaborateurId: fiche.id } })) === 0) {
      await prisma.collaborateurContrat.create({
        data: {
          collaborateurId: fiche.id,
          dateEntree: new Date("2022-01-01T00:00:00Z"),
          tauxActivite: f.taux,
          heuresHebdo: String(Math.round(42 * f.taux) / 100),
        },
      });
    }
    if (
      f.cout &&
      (await prisma.coutHoraire.count({ where: { collaborateurId: fiche.id } })) === 0
    ) {
      await prisma.coutHoraire.create({
        data: {
          collaborateurId: fiche.id,
          valeur: f.cout,
          valableDu: new Date("2026-01-01T00:00:00Z"),
          motif: "Coût de référence 2026 (fictif)",
        },
      });
    }
  }
  // Une absence pour maladie (aujourd'hui) et des vacances (la semaine prochaine).
  for (const [email, type, du, au] of [
    ["tomas.hottinguer@groupe-z.test", "maladie", 0, 2],
    ["lucas.beyeler@groupe-z.test", "vacances", 7, 11],
  ] as const) {
    const fiche = await ficheDe(email);
    if (fiche && (await prisma.absence.count({ where: { collaborateurId: fiche.id } })) === 0) {
      await prisma.absence.create({
        data: { collaborateurId: fiche.id, type, du: jour(du), au: jour(au) },
      });
    }
  }
  for (const c of COMPETENCES_FICTIVES) {
    const fiche = await ficheDe(c.email);
    const prestation = await prisma.prestation.findUnique({ where: { code: c.prestation } });
    const niveau = await prisma.niveauCompetence.findUnique({ where: { code: c.niveau } });
    if (fiche && prestation && niveau) {
      await prisma.competence.upsert({
        where: {
          collaborateurId_prestationId: { collaborateurId: fiche.id, prestationId: prestation.id },
        },
        update: {},
        create: { collaborateurId: fiche.id, prestationId: prestation.id, niveauId: niveau.id },
      });
    }
  }
}

/**
 * Mandats fictifs (FMS lot 1, étape 1.2) : un mandat pour les premiers
 * clients fiduciaires actifs du jeu, équipe reprise des affectations
 * fiduciaires, prestations variées ; un mandat de chaque statut utile aux
 * écrans. Idempotent : un client qui a déjà un mandat fiduciaire n'en reçoit
 * pas d'autre. La reprise réelle (étape 1.6) suivra la même logique.
 */
const PRESTATIONS_MANDAT_FICTIVES: readonly (readonly [string, "nous" | "client" | "tiers"])[][] = [
  [
    ["comptabilite", "nous"],
    ["bouclement", "nous"],
    ["salaires", "client"],
  ],
  [
    ["comptabilite", "client"],
    ["bouclement", "nous"],
    ["conseil_fiscal", "nous"],
  ],
  [["declaration_pp", "nous"]],
  [
    ["comptabilite", "nous"],
    ["salaires", "nous"],
    ["revision", "tiers"],
  ],
];

/**
 * Contacts fictifs (FMS lot 1, étape 1.7) : une fiduciaire précédente
 * partagée par deux sociétés, un comptable interne. Idempotent (par e-mail).
 */
/**
 * Correspondance fictive des anciens services fiduciaires (L1-5), comme si la
 * fiduciaire l'avait saisie dans Mandats → Prestations. Idempotent.
 */
export async function chargerCorrespondanceFictive(entites: Map<EntiteCode, string>) {
  const entiteId = entites.get("fiduciaire")!;
  const prestations = new Map(
    (
      await prisma.prestation.findMany({ where: { entiteId }, select: { id: true, code: true } })
    ).map((p) => [p.code, p.id]),
  );
  const data = Object.entries(CORRESPONDANCE_FICTIVE).flatMap(([service, codes]) =>
    codes
      .filter((c) => prestations.has(c))
      .map((c) => ({ entiteId, service, prestationId: prestations.get(c)! })),
  );
  await prisma.correspondanceService.createMany({ data, skipDuplicates: true });
}

export async function chargerContactsFictifs() {
  const clients = new Map(
    (
      await prisma.client.findMany({
        where: { numeroGroupe: { in: ["Z-000006", "Z-000007", "Z-000008"] } },
        select: { id: true, numeroGroupe: true },
      })
    ).map((c) => [c.numeroGroupe, c.id]),
  );
  const contacts = [
    {
      nom: "Brélaz",
      prenom: "Noémie",
      fonction: "Fiduciaire précédente",
      email: "noemie.brelaz@fiduciaire-fictive.test",
      telephone: "+41 21 555 01 10",
      liens: [
        { numero: "Z-000006", role: "comptabilite" as const, principal: false },
        { numero: "Z-000007", role: "comptabilite" as const, principal: true },
      ],
    },
    {
      nom: "Imhof",
      prenom: "Lukas",
      fonction: "Responsable administratif",
      email: "lukas.imhof@exemple-fictif.test",
      langue: "de" as const,
      liens: [{ numero: "Z-000008", role: "direction" as const, principal: true }],
    },
  ];
  for (const { liens, ...contact } of contacts) {
    const cibles = liens.filter((l) => clients.has(l.numero));
    if (cibles.length === 0 || (await prisma.contact.count({ where: { email: contact.email } }))) {
      continue;
    }
    await prisma.contact.create({
      data: {
        ...contact,
        clients: {
          create: cibles.map((l) => ({
            clientId: clients.get(l.numero)!,
            role: l.role,
            principal: l.principal,
          })),
        },
      },
    });
  }
}

export async function chargerMandatsFictifs(entites: Map<EntiteCode, string>) {
  const fiduciaire = entites.get("fiduciaire")!;
  const parDefaut = await prisma.utilisateur.findUniqueOrThrow({
    where: { email: "fiduciaire@groupe-z.test" },
    select: { id: true },
  });
  const prestations = new Map(
    (await prisma.prestation.findMany({ where: { entiteId: fiduciaire } })).map((p) => [
      p.code,
      p.id,
    ]),
  );
  const relations = await prisma.clientEntite.findMany({
    where: {
      entiteId: fiduciaire,
      statut: "actif",
      client: { numeroGroupe: { startsWith: "Z-" } },
    },
    orderBy: { client: { numeroGroupe: "asc" } },
    take: 8,
    select: { clientId: true, depuis: true },
  });
  for (const [i, r] of relations.entries()) {
    if (await prisma.mandat.count({ where: { clientId: r.clientId, entiteId: fiduciaire } })) {
      continue;
    }
    const affectations = await prisma.affectation.findMany({
      where: { clientId: r.clientId, entiteId: fiduciaire },
      orderBy: { role: "asc" },
    });
    const responsable =
      affectations.find((a) => a.role === "conseiller_principal")?.utilisateurId ?? parDefaut.id;
    const mandat = await prisma.mandat.create({
      data: {
        clientId: r.clientId,
        entiteId: fiduciaire,
        modeFacturation: i % 3 === 0 ? "forfait" : i % 3 === 1 ? "temps_passe" : "mixte",
        frequenceComptable: i % 2 === 0 ? "trimestrielle" : "annuelle",
        tvaAssujetti: i % 4 !== 2,
        ...(i % 4 !== 2
          ? { tvaMethode: i % 2 === 0 ? "effective" : "tdfn", tvaPeriodicite: "semestrielle" }
          : {}),
        logicielClient: i % 2 === 0 ? "Bexio" : null,
        logicielTenue: "Abacus",
        assurances: i % 3 === 0 ? "externe" : i % 3 === 1 ? "chez_nous" : "inconnu",
        membres: {
          create: [
            { utilisateurId: responsable, role: "responsable" },
            ...affectations
              .filter((a) => a.utilisateurId !== responsable)
              .map((a) => ({
                utilisateurId: a.utilisateurId,
                role:
                  a.role === "gestionnaire"
                    ? ("gestionnaire" as const)
                    : ("collaborateur" as const),
              })),
          ],
        },
        prestations: {
          create: PRESTATIONS_MANDAT_FICTIVES[i % PRESTATIONS_MANDAT_FICTIVES.length]!.flatMap(
            ([code, realisePar]) =>
              prestations.has(code) ? [{ prestationId: prestations.get(code)!, realisePar }] : [],
          ),
        },
      },
    });
    // Le dernier reste en préparation ; un autre est suspendu (motif obligatoire).
    if (i === relations.length - 1) {
      continue;
    }
    await prisma.mandat.update({
      where: { id: mandat.id },
      data: { statut: "actif", debut: r.depuis ?? new Date("2025-01-01") },
    });
    if (i === 3) {
      await prisma.mandat.update({
        where: { id: mandat.id },
        data: { statut: "suspendu", motifStatut: "Client en liquidation, en attente de décision" },
      });
    }
  }
}

/**
 * Modèles de processus fictifs (FMS lot 2, étape 2.3) : exemples pour montrer
 * le mécanisme, en attendant les vrais processus de la fiduciaire (L2-5),
 * saisis dans Administration → Modèles de processus. Idempotent (par libellé).
 */
type EtapeFictive = {
  titre: string;
  role: "gestionnaire" | "collaborateur" | "controleur" | null;
  delai: number;
  heures: number;
  apres?: readonly number[];
  prestation?: string;
};
const MODELES_PROCESSUS_FICTIFS: readonly {
  libelle: string;
  description: string;
  recurrence: "mensuelle" | "trimestrielle" | "annuelle";
  /** Étape 2.4 : lancé par le cron (modèles liés à une prestation). */
  lancement: "manuel" | "debut_periode" | "fin_periode";
  prestation: string | null;
  etapes: readonly EtapeFictive[];
}[] = [
  {
    libelle: "Bouclement annuel (exemple)",
    description: "Exemple fictif : des pièces du client à la remise des comptes annuels.",
    recurrence: "annuelle",
    lancement: "fin_periode",
    prestation: "bouclement",
    etapes: [
      { titre: "Collecter les pièces de clôture", role: "collaborateur", delai: 10, heures: 2 },
      {
        titre: "Saisir les écritures de clôture",
        role: "gestionnaire",
        delai: 5,
        heures: 6,
        apres: [1],
      },
      {
        titre: "Établir les comptes annuels",
        role: "gestionnaire",
        delai: 5,
        heures: 4,
        apres: [2],
      },
      { titre: "Contrôler le dossier", role: "controleur", delai: 3, heures: 1.5, apres: [3] },
      { titre: "Remettre les comptes au client", role: null, delai: 2, heures: 1, apres: [4] },
      {
        titre: "Préparer la déclaration d'impôt de la société",
        role: "gestionnaire",
        delai: 10,
        heures: 3,
        apres: [5],
        prestation: "conseil_fiscal",
      },
    ],
  },
  {
    libelle: "Décompte TVA trimestriel (exemple)",
    description: "Exemple fictif : contrôle, décompte et transmission à l'AFC.",
    recurrence: "trimestrielle",
    lancement: "manuel",
    prestation: null,
    etapes: [
      {
        titre: "Contrôler les écritures soumises à la TVA",
        role: "collaborateur",
        delai: 5,
        heures: 1.5,
      },
      { titre: "Établir le décompte TVA", role: "gestionnaire", delai: 3, heures: 1, apres: [1] },
      {
        titre: "Valider et transmettre le décompte",
        role: null,
        delai: 2,
        heures: 0.5,
        apres: [2],
      },
    ],
  },
  {
    libelle: "Salaires mensuels (exemple)",
    description: "Exemple fictif : des variables du mois aux fiches de salaire.",
    recurrence: "mensuelle",
    lancement: "debut_periode",
    prestation: "salaires",
    etapes: [
      { titre: "Recevoir les variables du mois", role: "collaborateur", delai: 3, heures: 0.5 },
      { titre: "Calculer les salaires", role: "collaborateur", delai: 2, heures: 2, apres: [1] },
      { titre: "Contrôler les salaires", role: "controleur", delai: 1, heures: 0.5, apres: [2] },
      {
        titre: "Envoyer les fiches et l'ordre de paiement",
        role: "collaborateur",
        delai: 1,
        heures: 0.5,
        apres: [3],
      },
    ],
  },
];

export async function chargerModelesProcessusFictifs(entites: Map<EntiteCode, string>) {
  const entiteId = entites.get("fiduciaire")!;
  const prestations = new Map(
    (
      await prisma.prestation.findMany({ where: { entiteId }, select: { id: true, code: true } })
    ).map((p) => [p.code, p.id]),
  );
  for (const m of MODELES_PROCESSUS_FICTIFS) {
    if (await prisma.modeleProcessus.count({ where: { entiteId, libelle: m.libelle } })) {
      continue;
    }
    const modele = await prisma.modeleProcessus.create({
      data: {
        entiteId,
        libelle: m.libelle,
        description: m.description,
        recurrence: m.recurrence,
        lancement: m.lancement,
        prestationId: m.prestation ? (prestations.get(m.prestation) ?? null) : null,
      },
    });
    const ids: string[] = [];
    for (const [i, e] of m.etapes.entries()) {
      const etape = await prisma.modeleEtape.create({
        data: {
          modeleId: modele.id,
          ordre: i + 1,
          titre: e.titre,
          role: e.role,
          delaiJours: e.delai,
          dureePrevueMinutes: Math.round(e.heures * 60),
          prestationId: e.prestation ? (prestations.get(e.prestation) ?? null) : null,
        },
      });
      ids.push(etape.id);
      for (const n of e.apres ?? []) {
        await prisma.modeleEtapeDependance.create({
          data: { etapeId: etape.id, dependDeId: ids[n - 1]! },
        });
      }
    }
  }
}

/**
 * Qualité fictive (FMS lot 5, étape 5.0) : deux listes de contrôle, une étape
 * « contrôle requis » dans deux modèles d'exemple, et deux tâches d'un mandat
 * fiduciaire tenues par le compte fiduciaire : l'une en attente de contrôle,
 * l'autre renvoyée « à corriger » par la direction. Inventé ; idempotent.
 */
const LISTES_CONTROLE_FICTIVES = [
  {
    libelle: "Bouclement annuel (exemple)",
    prestation: "bouclement",
    points: [
      ["Le bilan d'ouverture correspond au bilan de clôture précédent", true],
      ["Les comptes bancaires concordent avec les relevés au 31 décembre", true],
      ["Les débiteurs et créanciers sont justifiés par une liste", true],
      ["Les amortissements suivent le plan de l'année précédente", true],
      ["L'annexe est complète", false],
    ],
  },
  {
    libelle: "Décompte TVA (exemple)",
    prestation: "comptabilite",
    points: [
      ["Le chiffre d'affaires concorde avec la comptabilité", true],
      ["L'impôt préalable est justifié par des factures conformes", true],
      ["Les taux appliqués sont ceux de la période", true],
      ["Les corrections des périodes précédentes sont reprises", false],
    ],
  },
] as const;

export async function chargerQualiteFictive(entites: Map<EntiteCode, string>) {
  const entiteId = entites.get("fiduciaire")!;
  const prestations = new Map(
    (
      await prisma.prestation.findMany({ where: { entiteId }, select: { id: true, code: true } })
    ).map((p) => [p.code, p.id]),
  );
  const listes = new Map<string, string>();
  for (const l of LISTES_CONTROLE_FICTIVES) {
    const existante = await prisma.checklistModele.findFirst({
      where: { libelle: l.libelle },
      select: { id: true },
    });
    const liste =
      existante ??
      (await prisma.checklistModele.create({
        data: {
          libelle: l.libelle,
          prestationId: prestations.get(l.prestation) ?? null,
          points: {
            create: l.points.map(([libelle, obligatoire], i) => ({
              ordre: i + 1,
              libelle,
              obligatoire,
            })),
          },
        },
        select: { id: true },
      }));
    listes.set(l.libelle, liste.id);
  }
  const bouclement = listes.get("Bouclement annuel (exemple)")!;
  const tva = listes.get("Décompte TVA (exemple)")!;
  await prisma.modeleEtape.updateMany({
    where: {
      titre: "Établir les comptes annuels",
      modele: { libelle: "Bouclement annuel (exemple)" },
    },
    data: { controleRequis: true, checklistId: bouclement },
  });
  await prisma.modeleEtape.updateMany({
    where: {
      titre: "Établir le décompte TVA",
      modele: { libelle: "Décompte TVA trimestriel (exemple)" },
    },
    data: { controleRequis: true, checklistId: tva },
  });

  const [fiduciaire, direction] = await Promise.all([
    prisma.utilisateur.findUnique({ where: { email: "fiduciaire@groupe-z.test" } }),
    prisma.utilisateur.findUnique({ where: { email: "direction@groupe-z.test" } }),
  ]);
  if (!fiduciaire || !direction) return;
  if (await prisma.tache.count({ where: { titre: "Comptes annuels à établir (exemple)" } })) {
    return;
  }
  const mandat = await prisma.mandat.findFirst({
    where: { entiteId, statut: "actif", client: { numeroGroupe: { startsWith: "Z-" } } },
    // Le dernier : le premier client est effacé par le test nLPD de bout en bout.
    orderBy: { numero: "desc" },
    select: { id: true, clientId: true },
  });
  if (!mandat) return;
  const dans = (jours: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + jours);
    return d;
  };
  const commun = {
    clientId: mandat.clientId,
    entiteId,
    mandatId: mandat.id,
    responsableId: fiduciaire.id,
    creeParId: fiduciaire.id,
    controleRequis: true,
  };
  await prisma.tache.create({
    data: {
      ...commun,
      titre: "Comptes annuels à établir (exemple)",
      statut: "en_cours",
      echeance: dans(6),
      dureePrevueMinutes: 240,
      checklistId: bouclement,
      controleDemandeLe: new Date(),
    },
  });
  const aCorriger = await prisma.tache.create({
    data: {
      ...commun,
      titre: "Décompte TVA à revoir (exemple)",
      statut: "en_cours",
      echeance: dans(3),
      dureePrevueMinutes: 60,
      checklistId: tva,
    },
    select: { id: true },
  });
  const points = await prisma.checklistPoint.findMany({
    where: { checklistId: tva },
    orderBy: { ordre: "asc" },
  });
  await prisma.controle.create({
    data: {
      tacheId: aCorriger.id,
      mandatId: mandat.id,
      entiteId,
      checklistId: tva,
      checklistLibelle: "Décompte TVA (exemple)",
      prestationId: prestations.get("comptabilite") ?? null,
      controleurId: direction.id,
      resultat: "a_corriger",
      commentaire: "L'impôt préalable de mars n'est pas justifié (exemple).",
      points: {
        create: points.map((p) => ({
          ordre: p.ordre,
          libelle: p.libelle,
          obligatoire: p.obligatoire,
          reponse: p.ordre === 2 ? "non_conforme" : "conforme",
        })),
      },
    },
  });
}

/**
 * Anomalies fictives (FMS lot 5, étape 5.1) : celles du contrôle « à corriger »
 * d'exemple et sa tâche de correction ; un historique de deux tâches
 * contrôlées les mois passés (anomalies corrigées et acceptées) pour les
 * statistiques par cause. Inventé ; idempotent.
 */
export async function chargerAnomaliesFictives() {
  if (await prisma.anomalie.count()) return;
  const causes = new Map(
    (await prisma.causeAnomalie.findMany({ select: { id: true, libelle: true } })).map((c) => [
      c.libelle,
      c.id,
    ]),
  );
  const cause = (libelle: string) => causes.get(libelle)!;
  const direction = await prisma.utilisateur.findUnique({
    where: { email: "direction@groupe-z.test" },
  });
  const aCorriger = await prisma.controle.findFirst({
    where: { resultat: "a_corriger", tache: { titre: "Décompte TVA à revoir (exemple)" } },
    include: { tache: true, points: { orderBy: { ordre: "asc" } } },
  });
  if (!direction || !aCorriger?.tache || causes.size === 0) return;
  const tache = aCorriger.tache;
  const point = aCorriger.points.find((p) => p.reponse === "non_conforme");
  await prisma.anomalie.create({
    data: {
      controleId: aCorriger.id,
      controlePointId: point?.id ?? null,
      causeId: cause("Pièce manquante"),
      gravite: "majeure",
      description: "Deux factures fournisseurs de mars manquent (exemple).",
    },
  });
  const correction = await prisma.tache.create({
    data: {
      titre: `Corriger : ${tache.titre}`,
      description:
        "Contrôle « à corriger » de la tâche « Décompte TVA à revoir (exemple) ».\n\n- Pièce manquante (majeure)",
      responsableId: tache.responsableId,
      creeParId: direction.id,
      clientId: tache.clientId,
      entiteId: tache.entiteId,
      mandatId: tache.mandatId,
      priorite: "haute",
      echeance: tache.echeance,
    },
  });
  await prisma.controle.update({
    where: { id: aCorriger.id },
    data: { tacheCorrectionId: correction.id },
  });

  // Historique : deux tâches contrôlées et terminées les mois passés.
  const ilYa = (mois: number) => {
    const d = new Date();
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - mois);
    return d;
  };
  const historique = [
    {
      titre: "Comptes annuels 2025 établis (exemple)",
      corriger: { mois: 4, cause: "Mauvaise imputation", gravite: "majeure" as const },
      valider: { mois: 3, cause: "Erreur de saisie", gravite: "mineure" as const },
    },
    {
      titre: "Décompte TVA du troisième trimestre (exemple)",
      corriger: { mois: 2, cause: "Erreur de calcul", gravite: "majeure" as const },
      valider: { mois: 1, cause: null, gravite: "mineure" as const },
    },
  ];
  for (const h of historique) {
    const t = await prisma.tache.create({
      data: {
        titre: h.titre,
        responsableId: tache.responsableId,
        creeParId: tache.responsableId,
        clientId: tache.clientId,
        entiteId: tache.entiteId,
        mandatId: tache.mandatId,
        statut: "en_cours",
        controleRequis: true,
        echeance: ilYa(h.corriger.mois),
      },
    });
    const commun = {
      tacheId: t.id,
      mandatId: t.mandatId,
      entiteId: t.entiteId,
      prestationId: aCorriger.prestationId,
      controleurId: direction.id,
    };
    await prisma.controle.create({
      data: {
        ...commun,
        resultat: "a_corriger",
        commentaire: "À reprendre avant envoi (exemple).",
        createdAt: ilYa(h.corriger.mois),
        anomalies: {
          create: {
            causeId: cause(h.corriger.cause),
            gravite: h.corriger.gravite,
            statut: "corrigee",
            createdAt: ilYa(h.corriger.mois),
            traiteeLe: ilYa(h.valider.mois),
            traiteeParId: direction.id,
          },
        },
      },
    });
    await prisma.controle.create({
      data: {
        ...commun,
        resultat: "valide",
        createdAt: ilYa(h.valider.mois),
        ...(h.valider.cause
          ? {
              anomalies: {
                create: {
                  causeId: cause(h.valider.cause),
                  gravite: h.valider.gravite,
                  statut: "acceptee" as const,
                  createdAt: ilYa(h.valider.mois),
                  traiteeLe: ilYa(h.valider.mois),
                  traiteeParId: direction.id,
                },
              },
            }
          : {}),
      },
    });
    await prisma.tache.update({ where: { id: t.id }, data: { statut: "terminee" } });
  }
}

/**
 * Demandes clients fictives (FMS lot 5, étape 5.2) : chaque catégorie, chaque
 * statut, dont deux en retard (fiduciaire et courtage) et une avec sa tâche
 * liée. Objets inventés ; idempotent.
 */
/**
 * Étapes du pipeline par défaut (FMS lot 5, étape 5.4) : chaque entité a ses
 * cinq étapes ; une étape déjà réglée n'est pas touchée.
 */
async function chargerEtapesPipeline() {
  const defaut = [
    ["detectee", "Détectée", 10],
    ["proposee", "Proposée", 30],
    ["offre_en_cours", "Offre en cours", 60],
    ["signee", "Signée", 100],
    ["perdue", "Perdue", 0],
  ] as const;
  for (const e of await prisma.entite.findMany({ select: { id: true } })) {
    await prisma.etapePipeline.createMany({
      data: defaut.map(([statut, libelle, probabilite]) => ({
        entiteId: e.id,
        statut,
        libelle,
        probabilite,
      })),
      skipDuplicates: true,
    });
  }
}

/**
 * Offres fictives (FMS lot 5, étape 5.4) : une par statut. Brouillon (prospect
 * fiduciaire), envoyée à relancer (courtage), acceptée sans mandat préparé
 * (fiduciaire), refusée (informatique, « Prix »), expirée (courtage). Clients
 * fictifs des derniers numéros ; idempotent.
 */
export async function chargerOffresFictives() {
  await chargerEtapesPipeline();
  if ((await prisma.offre.count()) > 0) return;
  const [courtier, fiduciaire, informaticien] = await Promise.all(
    ["courtier", "fiduciaire", "informaticien"].map((n) =>
      prisma.utilisateur.findUnique({ where: { email: `${n}@groupe-z.test` } }),
    ),
  );
  if (!courtier || !fiduciaire || !informaticien) return;
  const entites = new Map(
    (await prisma.entite.findMany({ select: { id: true, code: true } })).map((e) => [e.code, e.id]),
  );
  const prestations = new Map(
    (
      await prisma.prestation.findMany({
        select: { id: true, code: true, entite: { select: { code: true } } },
      })
    ).map((p) => [`${p.entite.code}:${p.code}`, p.id]),
  );
  const prix = await prisma.motifPerte.findUnique({ where: { code: "prix" } });
  const jour = (decalage: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + decalage);
    return d;
  };
  // Clients actifs des derniers numéros (le test nLPD de bout en bout efface le premier).
  const clients = await prisma.client.findMany({
    where: { statut: "actif", numeroGroupe: { not: "Z-000001" } },
    orderBy: { numeroGroupe: "desc" },
    take: 40,
    select: {
      id: true,
      mandats: { select: { entite: { select: { code: true } } } },
    },
  });
  const sansFiduciaire = clients.find(
    (c) => !c.mandats.some((m) => m.entite.code === "fiduciaire"),
  );
  const autres = clients.filter((c) => c.id !== sansFiduciaire?.id);
  if (!sansFiduciaire || autres.length < 3 || !prix) return;

  type Ligne = {
    prestation?: string;
    libelle: string;
    quantite: number;
    unite: "heure" | "forfait";
    prix: number;
  };
  const creer = async (o: {
    opportuniteId: string;
    responsableId: string;
    date: number;
    validite: number;
    introduction?: string;
    lignes: Ligne[];
  }) => {
    const offre = await prisma.offre.create({
      data: {
        opportuniteId: o.opportuniteId,
        entiteId: "",
        responsableId: o.responsableId,
        creeParId: o.responsableId,
        dateOffre: jour(o.date),
        valableJusqua: jour(o.validite),
        introduction: o.introduction ?? null,
      },
      select: { id: true, entiteId: true },
    });
    const entite = [...entites].find(([, id]) => id === offre.entiteId)![0];
    await prisma.offreLigne.createMany({
      data: o.lignes.map((l, i) => ({
        offreId: offre.id,
        ordre: i + 1,
        prestationId: l.prestation ? (prestations.get(`${entite}:${l.prestation}`) ?? null) : null,
        libelle: l.libelle,
        quantite: l.quantite,
        unite: l.unite,
        prixUnitaire: l.prix,
      })),
    });
    return offre.id;
  };
  const opportunite = (d: {
    clientId?: string;
    prospectId?: string;
    entite: EntiteCode;
    service: string;
    titre: string;
    responsableId: string;
  }) =>
    prisma.opportunite.create({
      data: {
        clientId: d.clientId ?? null,
        prospectId: d.prospectId ?? null,
        entiteId: entites.get(d.entite)!,
        service: d.service,
        titre: d.titre,
        statut: "offre_en_cours",
        origine: "manuelle",
        responsableId: d.responsableId,
      },
      select: { id: true },
    });
  const envoyer = (id: string) =>
    prisma.offre.update({ where: { id }, data: { statut: "envoyee" } });

  // 1. Brouillon : l'opportunité du prospect « Boulangerie du Lac Sàrl ».
  const boulangerie = await prisma.opportunite.findFirst({
    where: { prospect: { nom: "Boulangerie du Lac Sàrl" } },
    select: { id: true },
  });
  if (boulangerie) {
    await creer({
      opportuniteId: boulangerie.id,
      responsableId: fiduciaire.id,
      date: 0,
      validite: 30,
      introduction: "Suite à notre entretien, voici notre proposition pour la tenue comptable.",
      lignes: [
        {
          prestation: "comptabilite",
          libelle: "Tenue de comptabilité",
          quantite: 30,
          unite: "heure",
          prix: 140,
        },
        {
          prestation: "bouclement",
          libelle: "Bouclement annuel",
          quantite: 1,
          unite: "forfait",
          prix: 600,
        },
      ],
    });
  }

  // 2. Envoyée, à relancer (courtage).
  const o2 = await opportunite({
    clientId: autres[0]!.id,
    entite: "courtage",
    service: "assurances_choses",
    titre: "Révision du portefeuille choses",
    responsableId: courtier.id,
  });
  const f2 = await creer({
    opportuniteId: o2.id,
    responsableId: courtier.id,
    date: -14,
    validite: 16,
    lignes: [
      {
        prestation: "analyse_assurances",
        libelle: "Analyse du portefeuille d'assurances",
        quantite: 4,
        unite: "heure",
        prix: 150,
      },
    ],
  });
  await envoyer(f2);
  await prisma.offre.update({
    where: { id: f2 },
    data: { envoyeeLe: jour(-14), relanceLe: jour(-4) },
  });

  // 3. Acceptée, mandat à préparer (fiduciaire).
  const o3 = await opportunite({
    clientId: sansFiduciaire.id,
    entite: "fiduciaire",
    service: "comptabilite",
    titre: "Comptabilité et salaires",
    responsableId: fiduciaire.id,
  });
  const f3 = await creer({
    opportuniteId: o3.id,
    responsableId: fiduciaire.id,
    date: -20,
    validite: 10,
    lignes: [
      {
        prestation: "comptabilite",
        libelle: "Tenue de comptabilité",
        quantite: 40,
        unite: "heure",
        prix: 140,
      },
      {
        prestation: "salaires",
        libelle: "Gestion des salaires (3 personnes)",
        quantite: 12,
        unite: "heure",
        prix: 130,
      },
      {
        prestation: "declaration_pp",
        libelle: "Déclaration d'impôt du gérant",
        quantite: 1,
        unite: "forfait",
        prix: 350,
      },
    ],
  });
  await envoyer(f3);
  await prisma.offre.update({ where: { id: f3 }, data: { statut: "acceptee" } });
  await prisma.offre.update({ where: { id: f3 }, data: { envoyeeLe: jour(-19) } });
  await prisma.opportunite.update({ where: { id: o3.id }, data: { statut: "signee" } });

  // 4. Refusée pour le prix (informatique) : l'opportunité est perdue.
  const o4 = await opportunite({
    clientId: autres[1]!.id,
    entite: "informatique",
    service: "infogerance",
    titre: "Infogérance des postes",
    responsableId: informaticien.id,
  });
  const f4 = await creer({
    opportuniteId: o4.id,
    responsableId: informaticien.id,
    date: -30,
    validite: 0,
    lignes: [
      {
        prestation: "infogerance",
        libelle: "Infogérance, forfait annuel",
        quantite: 1,
        unite: "forfait",
        prix: 7200,
      },
    ],
  });
  await envoyer(f4);
  await prisma.offre.update({ where: { id: f4 }, data: { envoyeeLe: jour(-29) } });
  await prisma.offre.update({
    where: { id: f4 },
    data: { statut: "refusee", motifRefusId: prix.id, motifRefus: "Budget limité cette année" },
  });
  await prisma.opportunite.update({
    where: { id: o4.id },
    data: { statut: "perdue", motifPerteId: prix.id, motifPerte: "Budget limité cette année" },
  });

  // 5. Expirée sans réponse (courtage).
  const o5 = await opportunite({
    clientId: autres[2]!.id,
    entite: "courtage",
    service: "prevoyance_lpp",
    titre: "Prévoyance LPP du personnel",
    responsableId: courtier.id,
  });
  const f5 = await creer({
    opportuniteId: o5.id,
    responsableId: courtier.id,
    date: -60,
    validite: -30,
    lignes: [{ libelle: "Étude comparative LPP", quantite: 1, unite: "forfait", prix: 900 }],
  });
  await envoyer(f5);
  await prisma.offre.update({
    where: { id: f5 },
    data: { statut: "expiree", envoyeeLe: jour(-60), relanceLe: null },
  });
  // Montants estimés des opportunités : le total de leur offre.
  for (const [o, f] of [
    [o2.id, f2],
    [o3.id, f3],
    [o4.id, f4],
    [o5.id, f5],
  ] as const) {
    const { montantTotal } = await prisma.offre.findUniqueOrThrow({
      where: { id: f },
      select: { montantTotal: true },
    });
    await prisma.opportunite.update({ where: { id: o }, data: { montantEstime: montantTotal } });
  }
}

/**
 * Prospects fictifs (FMS lot 5, étape 5.3) : six prospects d'origines
 * différentes, dont un converti, deux opportunités ; puis la reprise des
 * fiches « prospect » existantes (L5-6), idempotente.
 */
export async function chargerProspectsFictifs() {
  const [courtier, fiduciaire, informaticien] = await Promise.all(
    ["courtier", "fiduciaire", "informaticien"].map((n) =>
      prisma.utilisateur.findUnique({ where: { email: `${n}@groupe-z.test` } }),
    ),
  );
  const entites = new Map(
    (await prisma.entite.findMany({ select: { id: true, code: true } })).map((e) => [e.code, e.id]),
  );
  const origines = new Map(
    (await prisma.origineProspect.findMany({ select: { id: true, code: true } })).map((o) => [
      o.code,
      o.id,
    ]),
  );
  if (!courtier || !fiduciaire || !informaticien || origines.size === 0) return;
  const jour = (decalage: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + decalage);
    return d;
  };
  const fiches = [
    {
      type: "societe" as const,
      raisonSociale: "Boulangerie du Lac Sàrl",
      contact: "Nadia Perrin",
      email: "contact@boulangerie-du-lac.test",
      localite: "Morges",
      entite: "fiduciaire" as const,
      origine: "recommandation",
      recommandePar: "Client fictif Z-000012",
      responsableId: fiduciaire.id,
      prochaineAction: "Envoyer l'offre de tenue comptable",
      prochaineActionLe: jour(-3),
      statut: "en_contact" as const,
      opportunite: {
        service: "comptabilite",
        titre: "Tenue comptable",
        montant: 4800,
        statut: "offre_en_cours" as const,
      },
    },
    {
      type: "personne" as const,
      prenom: "Julien",
      nomFamille: "Morand",
      email: "julien.morand@exemple.test",
      localite: "Nyon",
      entite: "courtage" as const,
      origine: "salon",
      responsableId: courtier.id,
      prochaineAction: "Rappeler après le salon",
      prochaineActionLe: jour(4),
      statut: "nouveau" as const,
    },
    {
      type: "societe" as const,
      raisonSociale: "Atelier Vanel SA",
      contact: "Marc Vanel",
      telephone: "+41 21 000 00 41",
      localite: "Renens",
      entite: "informatique" as const,
      origine: "site_web",
      responsableId: informaticien.id,
      prochaineAction: "Audit du parc informatique",
      prochaineActionLe: jour(10),
      statut: "en_contact" as const,
      opportunite: {
        service: "infogerance",
        titre: "Infogérance du parc",
        montant: 9600,
        statut: "detectee" as const,
      },
    },
    {
      type: "personne" as const,
      prenom: "Sophie",
      nomFamille: "Brélaz",
      email: "sophie.brelaz@exemple.test",
      localite: "Vevey",
      entite: "courtage" as const,
      origine: "reseau",
      responsableId: courtier.id,
      statut: "sans_suite" as const,
      motifSansSuite: "A renouvelé chez son assureur actuel",
    },
    {
      type: "societe" as const,
      raisonSociale: "Cabinet Delorme",
      contact: "Anne Delorme",
      localite: "Lausanne",
      entite: "fiduciaire" as const,
      origine: "appel_entrant",
      responsableId: fiduciaire.id,
      prochaineAction: "Premier rendez-vous",
      prochaineActionLe: jour(0),
      statut: "nouveau" as const,
    },
  ];
  for (const f of fiches) {
    const nom = f.raisonSociale ?? `${f.prenom} ${f.nomFamille}`;
    if (await prisma.prospect.findFirst({ where: { nom }, select: { id: true } })) continue;
    const { entite, origine, opportunite, ...champs } = f;
    const prospect = await prisma.prospect.create({
      data: {
        ...champs,
        nom: "",
        entiteId: entites.get(entite)!,
        origineId: origines.get(origine)!,
        creeParId: f.responsableId,
      },
      select: { id: true },
    });
    if (opportunite) {
      await prisma.opportunite.create({
        data: {
          prospectId: prospect.id,
          entiteId: entites.get(entite)!,
          service: opportunite.service,
          titre: opportunite.titre,
          statut: opportunite.statut,
          origine: "manuelle",
          responsableId: f.responsableId,
          montantEstime: opportunite.montant,
        },
      });
    }
  }
  // Le prospect converti : un client actif des derniers numéros (le test nLPD
  // de bout en bout efface le premier).
  const nomConverti = "Garage des Alpes SA";
  if (!(await prisma.prospect.findFirst({ where: { nom: nomConverti }, select: { id: true } }))) {
    const client = await prisma.client.findFirst({
      where: {
        statut: "actif",
        type: "societe",
        prospectConverti: null,
        numeroGroupe: { not: "Z-000001" },
        entites: { some: { entite: { code: "courtage" }, statut: "actif" } },
      },
      orderBy: { numeroGroupe: "desc" },
      select: { id: true },
    });
    if (client) {
      await prisma.prospect.create({
        data: {
          type: "societe",
          raisonSociale: nomConverti,
          nom: "",
          contact: "Luc Favre",
          entiteId: entites.get("courtage")!,
          origineId: origines.get("vente_croisee")!,
          responsableId: courtier.id,
          creeParId: courtier.id,
          statut: "converti",
          clientId: client.id,
          convertiLe: jour(-30),
        },
      });
    }
  }
  // Reprise des fiches « prospect » sans rien d'un client (L5-6) : le seed les
  // recrée à chaque passage, la reprise les rattache au même prospect.
  await prisma.$queryRaw`SELECT app_reprendre_prospects()::text AS fait`;
}

export async function chargerDemandesFictives() {
  // Catégories par défaut de chaque entité (la migration les crée si les
  // entités existent déjà ; une base neuve ou vidée les reçoit ici).
  const defaut = [
    ["Pièce à fournir", 5, 1],
    ["Question", 3, 2],
    ["Attestation", 5, 3],
    ["Changement d'adresse ou de données", 2, 4],
    ["Autre", 5, 99],
  ] as const;
  for (const entite of await prisma.entite.findMany({ select: { id: true } })) {
    for (const [libelle, delaiJours, ordre] of defaut) {
      await prisma.categorieDemande.upsert({
        where: { entiteId_libelle: { entiteId: entite.id, libelle } },
        create: { entiteId: entite.id, libelle, delaiJours, ordre },
        update: {},
      });
    }
  }
  if (await prisma.demandeClient.count()) return;
  const [fiduciaire, courtier, backoffice] = await Promise.all(
    ["fiduciaire", "courtier", "backoffice"].map((n) =>
      prisma.utilisateur.findUnique({ where: { email: `${n}@groupe-z.test` } }),
    ),
  );
  if (!fiduciaire || !courtier || !backoffice) return;
  const categories = await prisma.categorieDemande.findMany({
    select: { id: true, libelle: true, entite: { select: { code: true } } },
  });
  const categorie = (entite: EntiteCode, debut: string) =>
    categories.find((c) => c.entite.code === entite && c.libelle.startsWith(debut))!;
  // Clients fictifs des derniers numéros : le test nLPD de bout en bout efface le premier.
  const clients = await prisma.client.findMany({
    where: { numeroGroupe: { startsWith: "Z-" }, statut: { not: "efface" } },
    orderBy: { numeroGroupe: "desc" },
    take: 6,
    select: { id: true },
  });
  if (clients.length < 6 || categories.length === 0) return;
  const jour = (decalage: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + decalage);
    return d;
  };
  const demandes = [
    {
      client: 0,
      entite: "fiduciaire" as const,
      cat: "Attestation",
      objet: "Attestation de salaire pour la banque (exemple)",
      canal: "email" as const,
      recue: -12,
      echeance: -5,
      statut: "en_cours" as const,
      responsable: fiduciaire.id,
    },
    {
      client: 1,
      entite: "courtage" as const,
      cat: "Question",
      objet: "Couverture du vélo électrique en ménage (exemple)",
      canal: "telephone" as const,
      recue: -8,
      echeance: -3,
      statut: "nouvelle" as const,
      responsable: courtier.id,
    },
    {
      client: 2,
      entite: "fiduciaire" as const,
      cat: "Pièce",
      objet: "Envoi du certificat de salaire 2025 (exemple)",
      canal: "courrier" as const,
      recue: -2,
      echeance: 3,
      statut: "attente_client" as const,
      responsable: fiduciaire.id,
    },
    {
      client: 3,
      entite: "fiduciaire" as const,
      cat: "Changement",
      objet: "Nouvelle adresse de la société (exemple)",
      canal: "guichet" as const,
      recue: -1,
      echeance: 1,
      statut: "nouvelle" as const,
      responsable: backoffice.id,
    },
    {
      client: 4,
      entite: "fiduciaire" as const,
      cat: "Question",
      objet: "Déductibilité des frais de formation (exemple)",
      canal: "email" as const,
      recue: -20,
      echeance: -17,
      statut: "repondue" as const,
      responsable: fiduciaire.id,
      reponse: "Déductibles en frais professionnels, réponse envoyée par e-mail (exemple).",
    },
    {
      client: 5,
      entite: "courtage" as const,
      cat: "Autre",
      objet: "Demande de rappel sans suite (exemple)",
      canal: "portail" as const,
      recue: -30,
      echeance: -25,
      statut: "classee" as const,
      responsable: courtier.id,
    },
    {
      client: 2,
      entite: "fiduciaire" as const,
      cat: "Pièce",
      objet: "Relevés bancaires du quatrième trimestre (exemple)",
      canal: "email" as const,
      recue: -1,
      echeance: 4,
      statut: "en_cours" as const,
      responsable: fiduciaire.id,
      tache: true,
    },
  ];
  for (const d of demandes) {
    const c = categorie(d.entite, d.cat);
    const client = clients[d.client]!;
    const cree = await prisma.demandeClient.create({
      data: {
        clientId: client.id,
        entiteId: (await prisma.entite.findUniqueOrThrow({ where: { code: d.entite } })).id,
        categorieId: c.id,
        objet: d.objet,
        canal: d.canal,
        recueLe: jour(d.recue),
        echeance: jour(d.echeance),
        statut: d.statut,
        responsableId: d.responsable,
        creeParId: d.responsable,
        reponse: d.reponse ?? null,
      },
    });
    if (d.tache) {
      const tache = await prisma.tache.create({
        data: {
          titre: d.objet,
          description: `Demande du client (${c.libelle}).`,
          clientId: client.id,
          entiteId: cree.entiteId,
          mandatId: cree.mandatId,
          responsableId: d.responsable,
          creeParId: d.responsable,
          echeance: jour(d.echeance),
        },
      });
      await prisma.demandeClient.update({ where: { id: cree.id }, data: { tacheId: tache.id } });
    }
  }
}

/**
 * Budgets fictifs (FMS lot 3, étape 3.0) : l'année en cours pour les mandats
 * fiduciaires non terminés, et l'année précédente pour le premier (reprise
 * d'une année sur l'autre). Heures et honoraires inventés ; idempotent.
 */
export async function chargerBudgetsFictifs() {
  const annee = new Date().getUTCFullYear();
  const mandats = await prisma.mandat.findMany({
    where: { statut: { not: "termine" }, client: { numeroGroupe: { startsWith: "Z-" } } },
    orderBy: { numero: "asc" },
    select: {
      id: true,
      prestations: {
        where: { realisePar: "nous" },
        select: { prestation: { select: { id: true, tarifHoraireVente: true } } },
      },
    },
  });
  for (const [i, m] of mandats.entries()) {
    const annees = i === 0 ? [annee - 1, annee] : [annee];
    for (const a of annees) {
      if (await prisma.budgetMandat.count({ where: { mandatId: m.id, annee: a } })) {
        continue;
      }
      for (const [j, { prestation }] of m.prestations.entries()) {
        const heures = 8 + ((i * 7 + j * 5) % 30);
        const tarif = Number(prestation.tarifHoraireVente?.toString() ?? 150);
        await prisma.budgetMandat.create({
          data: {
            mandatId: m.id,
            annee: a,
            prestationId: prestation.id,
            minutes: heures * 60,
            montant: (heures * tarif).toFixed(2),
            ...(j === 0 && i % 3 === 1 ? { tarifHoraire: (tarif - 10).toFixed(2) } : {}),
          },
        });
      }
    }
  }
}

/**
 * Honoraires facturés fictifs de l'année (FMS lot 3, étape 3.1) : d'une à
 * trois factures par mandat budgété, une part du budget qui varie d'un
 * mandat à l'autre ; quelques encaissées, une annulée, une note de crédit.
 * Les dates restent dans le passé de l'année en cours.
 */
export async function chargerHonorairesFictifs() {
  const aujourdhui = new Date();
  const annee = aujourdhui.getUTCFullYear();
  const moisMax = aujourdhui.getUTCMonth(); // 0 = janvier
  const mandats = await prisma.mandat.findMany({
    where: { budgets: { some: { annee } } },
    orderBy: { numero: "asc" },
    select: {
      id: true,
      entiteId: true,
      budgets: { where: { annee }, select: { montant: true, prestationId: true } },
    },
  });
  // Les numéros reprennent après le dernier de l'année : un mandat recréé
  // (client fictif effacé puis rétabli) ne réutilise pas un numéro pris.
  const dernier = await prisma.honoraire.findFirst({
    where: { numeroFacture: { startsWith: `FZ-${annee}-` } },
    orderBy: { numeroFacture: "desc" },
    select: { numeroFacture: true },
  });
  let numero = Number(dernier?.numeroFacture?.slice(-4) ?? 0) + 1;
  for (const [i, m] of mandats.entries()) {
    if (await prisma.honoraire.count({ where: { mandatId: m.id } })) {
      continue;
    }
    const budget = m.budgets.reduce((t, b) => t + Number(b.montant?.toString() ?? 0), 0);
    // De 40 % à 120 % du budget, selon le mandat.
    const part = 0.4 + ((i * 17) % 9) / 10;
    const factures = 1 + (i % 3);
    for (let f = 0; f < factures; f++) {
      const mois = Math.min(moisMax, f * 4 + (i % 3));
      const montant = Math.round(((budget * part) / factures) * 20) / 20;
      if (montant <= 0) continue;
      await prisma.honoraire.create({
        data: {
          mandatId: m.id,
          entiteId: m.entiteId,
          prestationId: m.budgets[f % m.budgets.length]?.prestationId ?? null,
          dateFacture: new Date(Date.UTC(annee, mois, 5 + (i % 20))),
          montant: montant.toFixed(2),
          numeroFacture: `FZ-${annee}-${String(numero++).padStart(4, "0")}`,
          statut: f === 0 && i % 2 === 0 ? "encaisse" : i === 4 && f === 1 ? "annule" : "facture",
        },
      });
    }
    if (i === 2) {
      await prisma.honoraire.create({
        data: {
          mandatId: m.id,
          entiteId: m.entiteId,
          dateFacture: new Date(Date.UTC(annee, moisMax, 1)),
          montant: "-150.00",
          numeroFacture: `FZ-${annee}-${String(numero++).padStart(4, "0")}`,
          remarque: "Note de crédit fictive (geste commercial)",
        },
      });
    }
  }
}

/**
 * Rentabilité fictive (FMS lot 3, étape 3.3) : un coût horaire complet pour
 * les membres des mandats qui n'en ont pas (sauf un, pour montrer « heures
 * sans coût »), et des heures validées sur les mandats budgétés de l'année,
 * de 50 % à 120 % du budget selon le mandat, plus quelques heures soumises.
 * Contexte du seed : interne, les règles de saisie ne s'appliquent pas.
 */
export async function chargerTempsFictifs() {
  const aujourdhui = new Date();
  const annee = aujourdhui.getUTCFullYear();
  const membres = await prisma.collaborateur.findMany({
    where: { utilisateur: { membreDeMandats: { some: {} } } },
    orderBy: { utilisateur: { email: "asc" } },
    select: { id: true, utilisateurId: true, _count: { select: { coutsHoraires: true } } },
  });
  for (const [i, c] of membres.slice(0, -1).entries()) {
    if (c._count.coutsHoraires === 0) {
      await prisma.coutHoraire.create({
        data: {
          collaborateurId: c.id,
          valeur: String(85 + ((i * 11) % 40)),
          valableDu: new Date(Date.UTC(annee, 0, 1)),
          motif: "Coût complet de référence (fictif)",
        },
      });
    }
  }
  if (await prisma.saisieTemps.count({ where: { mandatId: { not: null } } })) {
    return;
  }
  const mandats = await prisma.mandat.findMany({
    where: { budgets: { some: { annee } } },
    orderBy: { numero: "asc" },
    select: {
      id: true,
      clientId: true,
      entiteId: true,
      membres: { select: { utilisateurId: true }, orderBy: { createdAt: "asc" } },
      budgets: { where: { annee }, select: { minutes: true, prestationId: true } },
    },
  });
  const directeur = await prisma.utilisateur.findFirst({
    where: { email: "direction@groupe-z.test" },
    select: { id: true },
  });
  // Jour suivant libre par collaborateur : 4 heures par saisie, une saisie par jour et par mandat.
  const prochainJour = new Map<string, number>();
  // En janvier, aucun mois n'est écoulé : au moins 31 jours, sinon toutes les saisies
  // tombent le même jour et heurtent `saisie_temps_cellule`.
  const origine = Date.UTC(annee, 0, 1);
  const dernierJour = Math.max(
    Math.floor((Date.UTC(annee, aujourdhui.getUTCMonth(), 1) - origine) / 86_400_000),
    31,
  );
  // Contexte posé dans la transaction : il tient sur sa connexion.
  const lignes: Prisma.SaisieTempsCreateManyInput[] = [];
  for (const [i, m] of mandats.entries()) {
    const budget = m.budgets.reduce((t, b) => t + (b.minutes ?? 0), 0);
    if (budget === 0 || m.membres.length === 0) continue;
    const part = 0.5 + ((i * 13) % 8) / 10;
    let reste = Math.round((budget * part) / 15) * 15;
    let n = 0;
    while (reste > 0) {
      const auteur = m.membres[n % m.membres.length]!.utilisateurId;
      const jour = prochainJour.get(auteur) ?? 3;
      prochainJour.set(auteur, jour + 1);
      const date = new Date(origine + (jour % Math.max(dernierJour, 1)) * 86_400_000);
      const minutes = Math.min(240, reste);
      reste -= minutes;
      lignes.push({
        utilisateurId: auteur,
        date,
        minutes,
        entiteId: m.entiteId,
        clientId: m.clientId,
        mandatId: m.id,
        prestationId: m.budgets[n % m.budgets.length]?.prestationId ?? null,
        facturable: true,
        statut: "valide",
        soumisLe: date,
        valideLe: date,
        valideParId: directeur?.id ?? null,
      });
      n++;
    }
    // Quelques heures soumises, en attente de validation, ce mois-ci.
    if (i % 4 === 0) {
      lignes.push({
        utilisateurId: m.membres[0]!.utilisateurId,
        date: new Date(Date.UTC(annee, aujourdhui.getUTCMonth(), 1)),
        minutes: 120,
        entiteId: m.entiteId,
        clientId: m.clientId,
        mandatId: m.id,
        facturable: true,
        statut: "soumis",
        soumisLe: aujourdhui,
      });
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.acteur_type', 'systeme', true), set_config('app.acteur_libelle', 'seed', true)`;
    await tx.saisieTemps.createMany({ data: lignes });
  });
}

/**
 * Capacité (FMS lot 4, étape 4.0) : jours fériés vaudois, un contrat pour
 * chaque collaborateur qui n'en a pas (taux 100, 80 ou 60 %), quelques
 * absences à venir et un temps prévu sur une partie des tâches ouvertes, de
 * sorte qu'une personne soit en surcharge la semaine prochaine.
 */
export async function chargerCapaciteFictive() {
  const annee = new Date().getUTCFullYear();
  const lundi = (() => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d;
  })();
  const jour = (decalage: number) => new Date(lundi.getTime() + decalage * 86_400_000);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.acteur_type', 'systeme', true), set_config('app.acteur_libelle', 'seed', true)`;
    await tx.$executeRaw`UPDATE entite SET canton = 'VD' WHERE canton IS NULL`;
    for (const a of [annee, annee + 1]) {
      for (const f of joursFeriesVaud(a)) {
        const existe = await tx.jourFerie.findFirst({ where: { date: f.date, canton: f.canton } });
        if (!existe) await tx.jourFerie.create({ data: f });
      }
    }
    const sansContrat = await tx.collaborateur.findMany({
      where: { contrats: { none: {} }, statut: "actif" },
      orderBy: { utilisateur: { email: "asc" } },
      select: { id: true },
    });
    for (const [i, c] of sansContrat.entries()) {
      const taux = [100, 80, 100, 60][i % 4]!;
      await tx.collaborateurContrat.create({
        data: {
          collaborateurId: c.id,
          dateEntree: new Date("2023-01-01T00:00:00Z"),
          tauxActivite: taux,
          heuresHebdo: String(Math.round(42 * taux) / 100),
        },
      });
    }
    // Des vacances à venir, si la personne n'a encore aucune absence.
    for (const [email, du, au] of [
      ["backoffice@groupe-z.test", 14, 18],
      ["fiduciaire@groupe-z.test", 21, 25],
    ] as const) {
      const fiche = await tx.collaborateur.findFirst({ where: { utilisateur: { email } } });
      if (fiche && (await tx.absence.count({ where: { collaborateurId: fiche.id } })) === 0) {
        await tx.absence.create({
          data: { collaborateurId: fiche.id, type: "vacances", du: jour(du), au: jour(au) },
        });
      }
    }
    // Temps prévu sur une tâche ouverte sur deux qui n'en a pas.
    const ouvertes = await tx.tache.findMany({
      where: {
        statut: { in: ["a_faire", "en_cours"] },
        dureePrevueMinutes: null,
        echeance: { gte: lundi },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    for (const [i, t] of ouvertes.entries()) {
      if (i % 2 === 0) {
        await tx.tache.update({
          where: { id: t.id },
          data: { dureePrevueMinutes: [60, 120, 240, 90][i % 4] },
        });
      }
    }
    // Heures internes validées sur les 8 semaines passées, à des taux différents
    // (une personne sous-occupée), pour que la grille de capacité ait un passé.
    const debutPasse = jour(-56);
    const validateur = await tx.utilisateur.findFirst({
      where: { email: "direction@groupe-z.test" },
      select: { id: true },
    });
    const activites = await tx.activiteInterne.findMany({ orderBy: { code: "asc" } });
    const fiches = await tx.collaborateur.findMany({
      where: { statut: "actif", utilisateur: { actif: true } },
      orderBy: { utilisateur: { email: "asc" } },
      select: {
        utilisateurId: true,
        equipe: { select: { entiteId: true } },
        contrats: { select: { heuresHebdo: true, tauxActivite: true }, take: 1 },
      },
    });
    const parDefaut = await tx.entite.findUnique({ where: { code: "fiduciaire" } });
    const internes: Prisma.SaisieTempsCreateManyInput[] = [];
    for (const [i, f] of fiches.entries()) {
      const contrat = f.contrats[0];
      const entiteId = f.equipe?.entiteId ?? parDefaut?.id;
      if (!contrat || !entiteId || activites.length === 0) continue;
      const deja = await tx.saisieTemps.count({
        where: {
          utilisateurId: f.utilisateurId,
          activiteId: { not: null },
          date: { gte: debutPasse },
        },
      });
      if (deja > 0) continue;
      const hebdo = Number(contrat.heuresHebdo ?? (42 * Number(contrat.tauxActivite)) / 100);
      const part = [0.9, 0.75, 0.85, 0.45, 0.8, 0.95][i % 6]!;
      const minutes = Math.round((((hebdo * 60) / 5) * part) / 15) * 15;
      if (minutes <= 0) continue;
      for (let j = -56; j < 0; j++) {
        const date = jour(j);
        if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
        internes.push({
          utilisateurId: f.utilisateurId,
          date,
          minutes: Math.min(minutes, 1440),
          entiteId,
          activiteId: activites[(i + j + 56) % activites.length]!.id,
          facturable: false,
          statut: "valide",
          soumisLe: date,
          valideLe: date,
          valideParId: validateur?.id ?? null,
        });
      }
    }
    await tx.saisieTemps.createMany({ data: internes, skipDuplicates: true });
    // Surcharge : le back-office a une grosse semaine la semaine prochaine.
    const backoffice = await tx.utilisateur.findUnique({
      where: { email: "backoffice@groupe-z.test" },
      select: { id: true },
    });
    const entite = await tx.entite.findUnique({ where: { code: "fiduciaire" } });
    if (
      backoffice &&
      entite &&
      (await tx.tache.count({
        where: { responsableId: backoffice.id, titre: { startsWith: "Bouclement à préparer" } },
      })) === 0
    ) {
      await tx.tache.createMany({
        data: [0, 1, 2].map((n) => ({
          titre: `Bouclement à préparer (exemple ${n + 1})`,
          entiteId: entite.id,
          responsableId: backoffice.id,
          creeParId: backoffice.id,
          echeance: jour(9 + n),
          dureePrevueMinutes: 900,
        })),
      });
    }
  });
}

/** Affectations des clients sous mandat recalculées depuis l'équipe (étape 1.4). */
async function synchroniserAffectationsMandats() {
  await prisma.$executeRaw`SELECT app_synchroniser_affectations_mandat(id) FROM mandat WHERE statut <> 'termine'`;
}

export async function seed() {
  await contexteSeed();
  const { entites, roles } = await chargerReferentiels();
  await chargerReferentielsPhase1();
  await chargerCollaborateurs(roles);
  await chargerEquipesPrestationsFictives(entites);
  await chargerReferentielsPhase3(entites);
  await chargerRubriquesPermanentes();
  const jeu = genererJeuFictif(COLLABORATEURS);
  await chargerDonneesFictives(jeu, roles, entites);
  await chargerCollaborateursFictifs();
  await chargerMandatsFictifs(entites);
  await synchroniserAffectationsMandats();
  await chargerBudgetsFictifs();
  await chargerHonorairesFictifs();
  await chargerTempsFictifs();
  await chargerCapaciteFictive();
  await chargerModelesProcessusFictifs(entites);
  await chargerQualiteFictive(entites);
  await chargerAnomaliesFictives();
  await chargerDemandesFictives();
  await chargerContactsFictifs();
  await chargerCorrespondanceFictive(entites);
  await chargerProspectsFictifs();
  await chargerOffresFictives();
  return jeu;
}

const lanceDirectement =
  process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js");
if (lanceDirectement) {
  seed()
    .then(async (jeu) => {
      console.warn(
        `Seed terminé : ${ENTITES.length} entités, ${ROLES.length} rôles, ${jeu.collaborateurs.length} collaborateurs, ${jeu.clients.length} clients, ${jeu.affectations.length} affectations, ${jeu.liens.length} liens, ${jeu.identifiants.length} identifiants externes, ${jeu.consentements.length} consentements, ${jeu.evenements.length} événements métier, ${jeu.echeances.length} échéances, ${CATALOGUE_REGLES.length} règles, ${await prisma.mandat.count()} mandats.`,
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
