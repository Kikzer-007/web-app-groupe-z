import { NextResponse } from "next/server";
import { withCronSecret } from "@/lib/integration";
import { ACTEUR_MOTEUR, executerEnAttente } from "@/lib/regles/executer";

/**
 * Cron Vercel (vercel.json, toutes les 10 minutes) : reprend les événements
 * laissés `a_traiter` ou `erreur`. Un planning Windmill peut faire le même
 * travail via `POST /api/integration/regles/executer`.
 */
export const GET = withCronSecret(ACTEUR_MOTEUR, async (_request, contexte) => {
  const bilan = await executerEnAttente({ requete: contexte.requete });
  return NextResponse.json({ ...bilan, horodatage: new Date().toISOString() });
});
