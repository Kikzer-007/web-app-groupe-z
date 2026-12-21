import { NextResponse } from "next/server";
import { z } from "zod";
import { journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { schemaMotif } from "@/lib/nlpd/regles";
import { exporterProspect } from "@/lib/prospects/service";

const schemaParams = z.object({ id: z.uuid() });

/**
 * Droit d'accès d'un prospect (FMS lot 5, étape 5.3 ; plan § 9) :
 * `GET /api/nlpd/prospects/[id]?motif=...`, permission `nlpd.exporter`.
 * Toutes ses données en JSON ; l'export est journalisé avec le motif.
 */
export const GET = withAuthz<{ params: Promise<{ id: string }> }>(
  "nlpd.exporter",
  async (request, { contexte, params }) => {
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
    const donnees = await transactionPour(contexte, (tx) => exporterProspect(tx, lu.data.id));
    if (!donnees) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    await journaliserLecture(contexte, {
      ressource: "nlpd_export_prospect",
      ressourceId: lu.data.id,
      details: { motif: motif.data },
    });
    const exporteLe = new Date();
    const corps = JSON.stringify(
      { exporteLe: exporteLe.toISOString(), prospect: donnees },
      null,
      2,
    );
    return new Response(corps, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="export-nlpd-prospect-${exporteLe.toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  },
);
