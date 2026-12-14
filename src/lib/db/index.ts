import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { PrismaClient } from "@/generated/prisma/client";
import { prismaBase } from "./client";
import { parametresPour, type ContexteAcces } from "./contexte";

export type { ContexteAcces, ContexteRequete } from "./contexte";
// Espace de noms Prisma (types, Prisma.sql, Prisma.join) réexporté pour les modules qui en ont besoin sans toucher au client.
export { Prisma } from "@/generated/prisma/client";

/** Client Prisma dans une transaction interactive (pas de transactions imbriquées). */
export type DbTransaction = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

/**
 * Pose le contexte d'accès sur la transaction courante (`SET LOCAL` via
 * `set_config(..., true)`). Les politiques RLS et les triggers d'audit lisent
 * ces paramètres ; ils disparaissent à la fin de la transaction.
 */
function requeteContexte(ctx: ContexteAcces): Prisma.Sql {
  const p = parametresPour(ctx);
  return Prisma.sql`SELECT
    set_config('app.acteur_type', ${p["app.acteur_type"]}, true),
    set_config('app.acteur_libelle', ${p["app.acteur_libelle"]}, true),
    set_config('app.utilisateur_id', ${p["app.utilisateur_id"]}, true),
    set_config('app.roles', ${p["app.roles"]}, true),
    set_config('app.entites', ${p["app.entites"]}, true),
    set_config('app.permissions', ${p["app.permissions"]}, true),
    set_config('app.perimetres', ${p["app.perimetres"]}, true),
    set_config('app.requete_id', ${p["app.requete_id"]}, true),
    set_config('app.ip', ${p["app.ip"]}, true),
    set_config('app.user_agent', ${p["app.user_agent"]}, true)`;
}

/**
 * Client Prisma lié à un contexte d'accès.
 *
 * Chaque opération de modèle (findMany, update, ...) s'exécute dans sa propre
 * transaction précédée du `SET LOCAL` du contexte. Pour enchaîner plusieurs
 * opérations atomiquement, utiliser `transactionPour()`.
 */
export function dbPour(ctx: ContexteAcces) {
  const contexte = requeteContexte(ctx);
  // Même enveloppe pour les opérations de modèle et les requêtes SQL brutes :
  // sans elle, un `db.$queryRaw` tournerait sans contexte et RLS ne rendrait rien.
  async function sousContexte<A, R>(args: A, query: (args: A) => Prisma.PrismaPromise<R>) {
    const [, resultat] = await prismaBase.$transaction([
      prismaBase.$executeRaw(contexte),
      query(args),
    ]);
    return resultat;
  }
  return prismaBase.$extends({
    name: "contexteAcces",
    query: {
      $allModels: {
        $allOperations: ({ args, query }) => sousContexte(args, query),
      },
      $queryRaw: ({ args, query }) => sousContexte(args, query),
      $executeRaw: ({ args, query }) => sousContexte(args, query),
      $queryRawUnsafe: ({ args, query }) => sousContexte(args, query),
      $executeRawUnsafe: ({ args, query }) => sousContexte(args, query),
    },
  });
}

export type DbContextuel = ReturnType<typeof dbPour>;

/**
 * Client réservé à l'adaptateur better-auth (tables auth_*, sans RLS).
 * Ne sert à rien d'autre : toute donnée métier passe par dbPour().
 */
export function clientPourAdaptateurAuth(): PrismaClient {
  return prismaBase;
}

/**
 * Transaction interactive avec contexte : toutes les opérations faites sur `tx`
 * partagent la même transaction, le même contexte RLS et le même audit.
 */
export async function transactionPour<T>(
  ctx: ContexteAcces,
  fn: (tx: DbTransaction) => Promise<T>,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  return prismaBase.$transaction(
    async (tx) => {
      await tx.$executeRaw(requeteContexte(ctx));
      return fn(tx as DbTransaction);
    },
    { timeout: options.timeoutMs ?? 10_000 },
  );
}
