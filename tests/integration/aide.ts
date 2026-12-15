import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { PERIMETRES_DE_DEPART, permissionsDeDepart } from "@/lib/authz/permissions";

/**
 * Outils des tests d'intégration.
 *
 * `migrator` se connecte avec le rôle propriétaire : il contourne RLS et sert
 * uniquement à préparer et vérifier les données. Les comportements testés
 * passent par `dbPour()` / `transactionPour()` (rôle `groupez_app`).
 */
const urlMigration = process.env["DATABASE_URL_MIGRATION"];
if (!urlMigration) {
  throw new Error("DATABASE_URL_MIGRATION manquant");
}

export const poolMigrator = new Pool({ connectionString: urlMigration, max: 3 });
export const migrator = new PrismaClient({ adapter: new PrismaPg(poolMigrator) });

/**
 * Vide toutes les tables métier et d'authentification (ordre géré par
 * TRUNCATE ... CASCADE). Les comptes better-auth partagent leur identifiant
 * avec la fiche Utilisateur : on ne vide jamais l'un sans l'autre.
 */
export async function viderTables(): Promise<void> {
  await migrator.$executeRawUnsafe(
    'TRUNCATE TABLE "journal_audit", "correspondance_service", "contact_client", "contact", "mandat_membre", "mandat_prestation", "mandat", "acces", "piece_permanente", "rubrique_permanente", "affiliation_sociale", "donnees_entreprise", "element_validation", "ordre_externe", "demande_piece", "relance", "echeance", "opportunite", "declenchement_regle", "evenement_metier", "regle", "effacement_client", "duree_conservation", "document", "tache", "activite", "consentement", "texte_consentement", "identifiant_externe", "client_lien", "client_entite", "affectation", "client", "permission_utilisateur", "utilisateur_role", "utilisateur_entite", "utilisateur_perimetre", "utilisateur", "role_permission", "role_perimetre", "role_entite", "role", "entite", "auth_session", "auth_account", "auth_verification", "auth_user" CASCADE',
  );
}

/** Insère les référentiels (entités, rôles de départ avec leurs entités et permissions). */
export async function insererReferentiels() {
  const entites = await Promise.all(
    (
      [
        ["courtage", "Courtage", "courtage"],
        ["fiduciaire", "Fiduciaire", "fiduciaire"],
        ["informatique", "Netzys", "informatique"],
      ] as const
    ).map(([code, nom, couleur]) => migrator.entite.create({ data: { code, nom, couleur } })),
  );
  const parCode = Object.fromEntries(entites.map((e) => [e.code, e])) as Record<
    "courtage" | "fiduciaire" | "informatique",
    (typeof entites)[number]
  >;

  const definition = [
    ["courtier", "Courtier", ["courtage"]],
    ["fiduciaire", "Fiduciaire", ["fiduciaire"]],
    ["informaticien", "Informaticien Netzys", ["informatique"]],
    ["back_office", "Back-office", ["courtage", "fiduciaire", "informatique"]],
    ["direction", "Direction", ["courtage", "fiduciaire", "informatique"]],
    ["administrateur", "Administrateur", []],
  ] as const;

  const roles: Record<string, { id: string }> = {};
  for (const [code, libelle, codesEntites] of definition) {
    roles[code] = await migrator.role.create({
      data: {
        code,
        libelle,
        systeme: true,
        entites: { create: codesEntites.map((c) => ({ entiteId: parCode[c].id })) },
        permissions: { create: permissionsDeDepart(code).map((permission) => ({ permission })) },
        perimetres: { create: [...PERIMETRES_DE_DEPART[code]] },
      },
    });
  }
  return { entites: parCode, roles };
}

export async function fermer(): Promise<void> {
  await migrator.$disconnect();
  await poolMigrator.end();
}
