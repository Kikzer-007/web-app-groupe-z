import "server-only";
import { journaliserLecture } from "@/lib/audit";
import type { Prisma } from "@/lib/db";
import type { ContexteAcces } from "@/lib/db/contexte";
import { PLAFOND_EXPORT, reponseExport, type Colonne, type FormatExport } from "./index";

/**
 * Termine un export : journalise (qui, quoi, combien de lignes, filtres,
 * format, troncature) puis renvoie le fichier. Les lignes doivent avoir été
 * chargées avec `take: PLAFOND_EXPORT` : à ce nombre exact, l'export est
 * considéré comme tronqué.
 */
export async function repondreExport<T>({
  contexte,
  ressource,
  format,
  base,
  feuille,
  colonnes,
  lignes,
  filtres,
}: {
  contexte: ContexteAcces;
  ressource: string;
  format: FormatExport;
  base: string;
  feuille: string;
  colonnes: readonly Colonne<T>[];
  lignes: readonly T[];
  filtres?: Record<string, unknown>;
}): Promise<Response> {
  const tronque = lignes.length >= PLAFOND_EXPORT;
  await journaliserLecture(contexte, {
    ressource,
    ressourceId: `export-${format}`,
    details: {
      format,
      lignes: lignes.length,
      tronque,
      // Copie JSON : retire les valeurs indéfinies avant le journal.
      filtres: JSON.parse(JSON.stringify(filtres ?? {})) as Prisma.InputJsonObject,
    },
  });
  return reponseExport({ format, base, feuille, colonnes, lignes, tronque });
}
