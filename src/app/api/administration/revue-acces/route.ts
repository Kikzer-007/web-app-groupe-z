import { celluleCsv, lignesRevueAcces } from "@/lib/administration/acces";
import { chargerRevue } from "@/lib/administration/revue";
import { journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";
import { formaterDate } from "@/lib/format";

/**
 * Export CSV de la revue des accès « qui a accès à quoi » (FMS lot 0, étape
 * 0.5, écran 6). Permission `utilisateur.gerer` ; l'export est journalisé.
 * Séparateur point-virgule (Excel fr-CH), UTF-8 avec BOM.
 */
export const GET = withAuthz(
  "utilisateur.gerer",
  async (_request, { db, contexte, utilisateur }) => {
    const revue = await chargerRevue(db, utilisateur);
    await journaliserLecture(contexte, {
      ressource: "revue_acces",
      ressourceId: "export-csv",
      details: { format: "csv", collaborateurs: revue.length },
    });
    const lignes = lignesRevueAcces(revue, formaterDate);
    const csv = `﻿${lignes.map((l) => l.map(celluleCsv).join(";")).join("\r\n")}\r\n`;
    const jour = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="revue-acces-${jour}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
