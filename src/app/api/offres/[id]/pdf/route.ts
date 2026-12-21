import { NextResponse } from "next/server";
import { z } from "zod";
import { journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { genererPdfOffre } from "@/lib/offres/pdf";
import { chargerOffrePourPdf } from "@/lib/offres/service";

const schemaParams = z.object({ id: z.uuid() });

/**
 * PDF de l'offre (FMS lot 5, étape 5.4 ; L5-5) : `GET /api/offres/[id]/pdf`.
 * `offre.gerer`, RLS (l'offre doit être visible), lecture journalisée. En ligne,
 * jamais mise en cache ; l'envoi au client reste manuel.
 */
export const GET = withAuthz<{ params: Promise<{ id: string }> }>(
  "offre.gerer",
  async (_request, { contexte, params }) => {
    const lu = schemaParams.safeParse(params);
    if (!lu.success) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    const donnees = await transactionPour(contexte, (tx) => chargerOffrePourPdf(tx, lu.data.id));
    if (!donnees) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    await journaliserLecture(contexte, {
      ressource: "offre",
      ressourceId: donnees.offre.id,
      clientId: donnees.offre.opportunite.clientId ?? undefined,
    });
    const pdf = await genererPdfOffre(donnees);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="offre-${donnees.offre.numero}.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "no-store",
      },
    });
  },
);
