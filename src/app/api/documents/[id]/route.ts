import { NextResponse } from "next/server";
import { z } from "zod";
import { journaliserEvenement, journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";
import { dispositionContenu, peutAfficherEnLigne } from "@/lib/documents/regles";
import { chargerDocumentPourLecture } from "@/lib/documents/service";
import { stockageDocuments } from "@/lib/documents/stockage";

const schemaParams = z.object({ id: z.uuid() });

/**
 * Téléchargement d'un document : `GET /api/documents/[id]` (`?disposition=inline`
 * pour l'aperçu des PDF et images dans la fiche).
 *
 * Barrières : `withAuthz("document.lire")` (401 / 403 journalisé), puis RLS
 * (entité du document et sensibilité) : un document invisible répond 404
 * comme un identifiant inconnu, sans révéler son existence, et le refus est
 * journalisé (`acces_refuse`, ressource `document`). Chaque lecture réussie est
 * journalisée (`lecture`, ressource `document`). Réponse jamais mise en cache,
 * type figé (`nosniff` global), nom d'origine dans `Content-Disposition`.
 */
export const GET = withAuthz<{ params: Promise<{ id: string }> }>(
  "document.lire",
  async (request, { contexte, db, params }) => {
    const lu = schemaParams.safeParse(params);
    if (!lu.success) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    const document = await chargerDocumentPourLecture(db, lu.data.id);
    if (!document) {
      await journaliserEvenement(contexte, {
        action: "acces_refuse",
        ressource: "document",
        ressourceId: lu.data.id,
        details: { raison: "document_invisible_ou_inconnu" },
      });
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    const contenu = await stockageDocuments().lire(document.cleStockage);
    if (!contenu) {
      return NextResponse.json({ erreur: "fichier_indisponible" }, { status: 502 });
    }
    await journaliserLecture(contexte, {
      ressource: "document",
      ressourceId: document.id,
      clientId: document.clientId,
      entiteId: document.entiteId ?? undefined,
    });
    const enLigne =
      new URL(request.url).searchParams.get("disposition") === "inline" &&
      peutAfficherEnLigne(document.mimeType);
    return new Response(new Uint8Array(contenu), {
      headers: {
        "Content-Type": document.mimeType,
        "Content-Disposition": dispositionContenu(document.nom, enLigne ? "inline" : "attachment"),
        "Content-Length": String(contenu.byteLength),
        "Cache-Control": "private, no-store",
        // Un fichier affiché en ligne n'exécute rien : pas de script, pas de ressource externe.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Robots-Tag": "noindex",
      },
    });
  },
);
