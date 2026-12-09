import { withAuthz } from "@/lib/authz";
import { formaterDate, formaterDateHeure } from "@/lib/format";
import { resumerEvenement } from "@/lib/regles/evenements";
import { chargerRegle } from "@/lib/regles/service";

/**
 * Export CSV des déclenchements d'une règle (ceux que RLS laisse voir),
 * permission `regle.lire`. Séparateur point-virgule (Excel fr-CH), UTF-8 avec BOM.
 */
const CODE = /^[a-z][a-z0-9_]{2,63}$/;

function cellule(valeur: unknown): string {
  const texte = valeur === null || valeur === undefined ? "" : String(valeur);
  return /[;"\n\r]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

export const GET = withAuthz<{ params: Promise<{ code: string }> }>(
  "regle.lire",
  async (_request, { db, params }) => {
    if (!CODE.test(params.code)) {
      return new Response("Règle inconnue", { status: 404 });
    }
    const charge = await chargerRegle(db, params.code, 5000);
    if (!charge) {
      return new Response("Règle inconnue", { status: 404 });
    }
    const lignes = [
      [
        "Horodatage",
        "Client",
        "Numéro groupe",
        "Événement",
        "Survenu le",
        "Statut",
        "Message",
        "Détails",
      ],
      ...charge.declenchements.map((d) => [
        formaterDateHeure(d.createdAt),
        d.client.nom,
        d.client.numeroGroupe,
        resumerEvenement(d.evenement.type, (d.evenement.donnees ?? {}) as Record<string, unknown>),
        formaterDate(d.evenement.survenuLe),
        d.statut,
        d.message ?? "",
        d.details ? JSON.stringify(d.details) : "",
      ]),
    ];
    const csv = `﻿${lignes.map((l) => l.map(cellule).join(";")).join("\r\n")}\r\n`;
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="declenchements-${charge.regle.code}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
