import { NextResponse } from "next/server";
import { dbPour } from "@/lib/db";
import { withServiceToken } from "@/lib/integration";
import { schemaFiltresOrdres } from "@/lib/validation/regles";
import { chargerOrdres } from "@/lib/validation/service";

/**
 * Ordres externes à écrire dans un système maître (phase 3, étape 6). Le
 * script Windmill `abacus/ecrire.ts` (phase 2 reportée) lit les ordres
 * `en_attente`, écrit dans Abacus, puis renvoie le résultat par
 * `PATCH /api/integration/ordres/[id]`. Paramètres : `statut` (défaut
 * `en_attente`), `systeme`, `limite` (100 par défaut, 500 au plus).
 */
export const GET = withServiceToken(async (request, { contexte }) => {
  const params = new URL(request.url).searchParams;
  const filtres = schemaFiltresOrdres.parse({
    statut: params.get("statut") ?? "en_attente",
    systeme: params.get("systeme") ?? undefined,
    limite: params.get("limite") ?? undefined,
  });
  const ordres = await chargerOrdres(dbPour(contexte), filtres);
  return NextResponse.json(
    {
      total: ordres.length,
      ordres: ordres.map((o) => ({
        id: o.id,
        systeme: o.systeme,
        type: o.type,
        statut: o.statut,
        tentatives: o.tentatives,
        client: { id: o.client.id, numeroGroupe: o.client.numeroGroupe, nom: o.client.nom },
        entite: o.entite.code,
        approuveLe: o.approuveLe,
        approuvePar: `${o.approuvePar.prenom} ${o.approuvePar.nom}`,
        chargeUtile: o.chargeUtile,
        reponse: o.reponse,
        windmillJobId: o.windmillJobId,
        confirmeLe: o.confirmeLe,
        elements: o.elements,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
