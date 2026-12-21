import { NextResponse } from "next/server";
import { ACTEUR_DEPASSEMENTS, verifierDepassements } from "@/lib/finances/service";
import { withCronSecret } from "@/lib/integration";

/**
 * Cron Vercel (vercel.json, chaque matin) : note les seuils de budget
 * franchis et crée la tâche au responsable du mandat (FMS lot 3, étape 3.4).
 * Idempotent : un seuil déjà noté pour l'année ne recrée jamais de tâche.
 */
export const GET = withCronSecret(ACTEUR_DEPASSEMENTS, async (_request, contexte) => {
  const bilan = await verifierDepassements({ requete: contexte.requete });
  return NextResponse.json({ ...bilan, horodatage: new Date().toISOString() });
});
