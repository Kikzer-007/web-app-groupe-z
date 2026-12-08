import "server-only";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/env";

/**
 * Client Prisma de base, connecté avec le rôle d'exécution `groupez_app`.
 *
 * NE PAS IMPORTER en dehors de `src/lib/db` : sans contexte d'accès, les
 * politiques RLS refusent tout et rien n'est audité. Passer par `dbPour()` ou
 * `transactionPour()` (src/lib/db/index.ts). Une règle ESLint l'interdit.
 */
const globalPourDev = globalThis as unknown as {
  __groupezPool?: Pool;
  __groupezPrisma?: PrismaClient;
};

function creerPool(): Pool {
  return new Pool({
    connectionString: env.DATABASE_URL,
    max: env.DATABASE_POOL_MAX,
    application_name: "groupe-z-webapp",
  });
}

export const pool: Pool = globalPourDev.__groupezPool ?? creerPool();

export const prismaBase: PrismaClient =
  globalPourDev.__groupezPrisma ??
  new PrismaClient({
    adapter: new PrismaPg(pool),
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

// En développement, Next recharge les modules : on garde une seule instance.
if (env.NODE_ENV !== "production") {
  globalPourDev.__groupezPool = pool;
  globalPourDev.__groupezPrisma = prismaBase;
}
