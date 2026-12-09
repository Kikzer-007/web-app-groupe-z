import { NextResponse } from "next/server";
import { envoyerRelancesDues } from "@/lib/echeances/service";
import { withServiceToken } from "@/lib/integration";

/**
 * Envoi des relances d'échéances dues à la demande de Windmill (planning) ;
 * même travail que `GET /api/cron/relances`. Corps facultatif : `{ "limite": 100 }`.
 */
export const POST = withServiceToken(async (request, { contexte }) => {
  let limite: number | undefined;
  try {
    const corps = (await request.json()) as { limite?: unknown } | null;
    if (typeof corps?.limite === "number") limite = corps.limite;
  } catch {
    // corps vide : valeurs par défaut
  }
  const bilan = await envoyerRelancesDues({ limite, requete: contexte.requete });
  return NextResponse.json({ ...bilan, horodatage: new Date().toISOString() });
});
