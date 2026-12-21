import { NextResponse } from "next/server";
import { withCronSecret } from "@/lib/integration";
import { expirerOffres } from "@/lib/offres/service";
import { ACTEUR_CONSERVATION, purgerProspects } from "@/lib/prospects/service";

/**
 * Cron Vercel (vercel.json, chaque nuit) : tâche de conservation (FMS lot 5,
 * étape 5.3 ; L5-7). Efface les prospects non convertis sans activité depuis
 * 24 mois, avec le contenu de leur journal. Depuis l'étape 5.4, elle marque
 * aussi « expirées » les offres envoyées dont la validité est passée. Idempotent.
 */
export const GET = withCronSecret(ACTEUR_CONSERVATION, async (_request, contexte) => {
  const bilan = await purgerProspects({ requete: contexte.requete });
  const offres = await expirerOffres({ requete: contexte.requete });
  return NextResponse.json({ ...bilan, ...offres, horodatage: new Date().toISOString() });
});
