import { NextResponse } from "next/server";
import { env } from "@/env";
import { transactionPour } from "@/lib/db";
import { withServiceToken } from "@/lib/integration";

/**
 * Sonde Windmill : prouve que le jeton de service est accepté et que la base
 * répond. Réservée au service (jeton) ; la sonde publique reste /api/health.
 */
export const GET = withServiceToken(async (_request, { contexte, generation }) => {
  let base: "ok" | "erreur" = "ok";
  try {
    await transactionPour(contexte, (tx) => tx.$queryRaw`SELECT 1`, { timeoutMs: 3_000 });
  } catch {
    base = "erreur";
  }
  return NextResponse.json(
    {
      statut: base === "ok" ? "ok" : "degrade",
      version: env.APP_VERSION,
      environnement: env.APP_ENV,
      horodatage: new Date().toISOString(),
      base,
      jeton: generation,
    },
    { status: base === "ok" ? 200 : 503 },
  );
});
