/**
 * Script d'exploitation : reprise des clients fiduciaires en mandats (FMS
 * lot 1, étape 1.6 ; docs/plans/fms-lot-1.md § 8).
 *
 *   npm run mandats:reprise                      à blanc : rapport, rien n'est écrit
 *   npm run mandats:reprise -- --executer        exécute la reprise
 *   options : --correspondance fichier.json      remplace la correspondance saisie
 *                                                (service → [codes de prestation])
 *             --date AAAA-MM-JJ                  début des mandats sans date connue
 *
 * Rôle de migration (DATABASE_URL_MIGRATION), contexte « systeme » : chaque
 * écriture est journalisée sous « script mandats:reprise ». Idempotent : un
 * client qui a déjà un mandat fiduciaire n'est pas touché. La correspondance
 * service → prestations est celle saisie dans Mandats → Prestations (L1-5) ;
 * lancer à blanc, relire le rapport, puis exécuter.
 */
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  appliquerReprise,
  chargerCorrespondance,
  planifierReprise,
  rapportReprise,
  type Correspondance,
} from "../src/lib/mandats/reprise";

function lireArguments(argv: readonly string[]) {
  const valeur = (nom: string) => {
    const i = argv.indexOf(nom);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const date = valeur("--date") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("--date attend AAAA-MM-JJ");
  }
  const fichier = valeur("--correspondance");
  let correspondance: Correspondance | null = null;
  if (fichier) {
    const lu: unknown = JSON.parse(readFileSync(fichier, "utf8"));
    if (
      !lu ||
      typeof lu !== "object" ||
      !Object.values(lu).every((v) => Array.isArray(v) && v.every((c) => typeof c === "string"))
    ) {
      throw new Error(`${fichier} : objet { "service": ["code_prestation", …] } attendu`);
    }
    correspondance = lu as Correspondance;
  }
  return {
    executer: argv.includes("--executer"),
    date: new Date(`${date}T00:00:00Z`),
    correspondance,
    source: fichier ?? "saisie dans Mandats → Prestations",
  };
}

async function main() {
  const args = lireArguments(process.argv.slice(2));
  const url = process.env.DATABASE_URL_MIGRATION;
  if (!url) {
    throw new Error("DATABASE_URL_MIGRATION manquante (rôle de migration requis).");
  }
  const pool = new Pool({ connectionString: url, max: 1 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const sortie = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.acteur_type', 'systeme', true),
          set_config('app.acteur_libelle', 'script mandats:reprise', true)`;
        const correspondance = args.correspondance ?? (await chargerCorrespondance(tx));
        if (Object.keys(correspondance).length === 0) {
          throw new Error(
            "Aucune correspondance service → prestations : la saisir dans Mandats → Prestations.",
          );
        }
        const plan = await planifierReprise(tx, correspondance, args.date);
        const resultat = args.executer ? await appliquerReprise(tx, plan) : null;
        return rapportReprise(plan, resultat);
      },
      { timeout: 600_000 },
    );
    process.stdout.write(`Correspondance : ${args.source}\n${sortie}`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
