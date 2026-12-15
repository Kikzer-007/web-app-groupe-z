import { celluleCsv } from "@/lib/administration/acces";
import { journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";
import { formaterDate } from "@/lib/format";
import { filtreMandats, lignesCsvPortefeuille, lireFiltres } from "@/lib/mandats/portefeuille";
import { SELECTION_PORTEFEUILLE } from "@/lib/mandats/service";

/** Au-delà, l'export est tronqué (et le dit dans le journal). */
const PLAFOND_EXPORT = 5000;

/**
 * Export CSV du portefeuille des mandats (FMS lot 1, étape 1.5) : mêmes
 * filtres que l'écran, sans pagination ; la base limite au périmètre de
 * l'utilisateur. Permission `mandat.consulter` ; l'export est journalisé.
 * Séparateur point-virgule (Excel fr-CH), UTF-8 avec BOM.
 */
export const GET = withAuthz("mandat.consulter", async (request, { db, contexte, utilisateur }) => {
  const filtres = lireFiltres(Object.fromEntries(new URL(request.url).searchParams));
  const mandats = await db.mandat.findMany({
    where: filtreMandats(filtres, utilisateur.id),
    select: SELECTION_PORTEFEUILLE,
    orderBy: [{ client: { nom: "asc" } }, { numero: "asc" }],
    take: PLAFOND_EXPORT,
  });
  await journaliserLecture(contexte, {
    ressource: "mandat",
    ressourceId: "export-csv",
    details: {
      format: "csv",
      mandats: mandats.length,
      tronque: mandats.length === PLAFOND_EXPORT,
      filtres: { ...filtres, page: undefined },
    },
  });
  const lignes = lignesCsvPortefeuille(mandats, formaterDate);
  const csv = `﻿${lignes.map((l) => l.map(celluleCsv).join(";")).join("\r\n")}\r\n`;
  const jour = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mandats-${jour}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
