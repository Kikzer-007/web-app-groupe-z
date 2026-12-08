import { NextResponse } from "next/server";
import { z } from "zod";
import { journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";
import { genererPdfConsentement } from "@/lib/consentements/pdf";
import { chargerPourImpression } from "@/lib/consentements/service";

const schemaParams = z.object({ id: z.uuid(), consentementId: z.uuid() });

/**
 * PDF imprimable d'un consentement : `GET /api/clients/[id]/consentements/[consentementId]/pdf`.
 *
 * Trois barrières : `withAuthz("consentement.gerer")` (refus journalisé), RLS
 * (le client doit être visible), puis journalisation de la lecture
 * (ressource `consentement`). Réponse en ligne (`inline`) pour impression
 * depuis le navigateur, jamais mise en cache.
 */
export const GET = withAuthz<{ params: Promise<{ id: string; consentementId: string }> }>(
  "consentement.gerer",
  async (_request, { contexte, params }) => {
    const lu = schemaParams.safeParse(params);
    if (!lu.success) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    const consentement = await chargerPourImpression(contexte, lu.data.id, lu.data.consentementId);
    if (!consentement) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    await journaliserLecture(contexte, {
      ressource: "consentement",
      ressourceId: consentement.id,
      clientId: lu.data.id,
    });
    const pdf = await genererPdfConsentement(consentement);
    const nom = `consentement-${consentement.client.numeroGroupe}-${consentement.texte.code}-v${consentement.texte.version}.pdf`;
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${nom}"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "no-store",
      },
    });
  },
);
