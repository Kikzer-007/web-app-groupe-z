import { NextResponse } from "next/server";
import { withCronSecret } from "@/lib/integration";
import { ACTEUR_PROCESSUS, lancerProcessusAutomatiques } from "@/lib/processus/service";

/**
 * Cron Vercel (vercel.json, chaque matin) : lance les processus des modèles
 * automatiques pour la période due (FMS lot 2, étape 2.4). Idempotent : un
 * processus existant n'est jamais recréé, on peut relancer sans risque.
 */
export const GET = withCronSecret(ACTEUR_PROCESSUS, async (_request, contexte) => {
  const bilan = await lancerProcessusAutomatiques({ requete: contexte.requete });
  return NextResponse.json({ ...bilan, horodatage: new Date().toISOString() });
});
