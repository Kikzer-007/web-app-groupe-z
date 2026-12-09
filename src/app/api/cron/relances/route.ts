import { NextResponse } from "next/server";
import { ACTEUR_RELANCES, envoyerRelancesDues } from "@/lib/echeances/service";
import { withCronSecret } from "@/lib/integration";

/**
 * Cron Vercel (vercel.json, chaque matin) : envoie les relances d'échéances
 * dues (courriel au client, tâche au collaborateur). Un planning Windmill peut
 * faire le même travail via `POST /api/integration/relances/envoyer`.
 */
export const GET = withCronSecret(ACTEUR_RELANCES, async (_request, contexte) => {
  const bilan = await envoyerRelancesDues({ requete: contexte.requete });
  return NextResponse.json({ ...bilan, horodatage: new Date().toISOString() });
});
