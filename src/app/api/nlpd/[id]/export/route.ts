import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuthz } from "@/lib/authz";
import { schemaMotif } from "@/lib/nlpd/regles";
import { exporterClient } from "@/lib/nlpd/service";

const schemaParams = z.object({ id: z.uuid() });

/**
 * Export nLPD d'un client : `GET /api/nlpd/[id]/export?motif=...` (permission
 * `nlpd.exporter`, administrateur). Archive ZIP : `client.json`, `client.pdf`,
 * fichiers des documents. L'export est journalisé avec le motif ; la réponse
 * n'est jamais mise en cache.
 */
export const GET = withAuthz<{ params: Promise<{ id: string }> }>(
  "nlpd.exporter",
  async (request, { utilisateur, params }) => {
    const lu = schemaParams.safeParse(params);
    if (!lu.success) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    const motif = schemaMotif.safeParse(new URL(request.url).searchParams.get("motif") ?? "");
    if (!motif.success) {
      return NextResponse.json(
        { erreur: "motif_invalide", message: motif.error.issues[0]?.message },
        { status: 400 },
      );
    }
    const resultat = await exporterClient(utilisateur, lu.data.id, motif.data);
    if (!resultat.ok) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    return new Response(new Uint8Array(resultat.zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${resultat.nomFichier}"`,
        "Content-Length": String(resultat.zip.byteLength),
        "Cache-Control": "private, no-store",
      },
    });
  },
);
