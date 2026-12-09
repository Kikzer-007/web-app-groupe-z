import { NextResponse } from "next/server";
import { withServiceToken } from "@/lib/integration";
import { executerEnAttente } from "@/lib/regles/executer";

/**
 * Reprise des événements `a_traiter` et `erreur` à la demande de Windmill
 * (planning) ; même travail que `GET /api/cron/regles`. Corps facultatif :
 * `{ "limite": 100 }`.
 */
export const POST = withServiceToken(async (request, { contexte }) => {
  let limite: number | undefined;
  try {
    const corps = (await request.json()) as { limite?: unknown } | null;
    if (typeof corps?.limite === "number") limite = corps.limite;
  } catch {
    // corps vide : valeurs par défaut
  }
  const bilan = await executerEnAttente({ limite, requete: contexte.requete });
  return NextResponse.json({ ...bilan, horodatage: new Date().toISOString() });
});
