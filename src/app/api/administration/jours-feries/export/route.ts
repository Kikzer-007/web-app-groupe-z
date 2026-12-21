import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { lireAnneeFeries } from "@/lib/capacite/regles";
import { chargerJoursFeries } from "@/lib/capacite/service";

type Ligne = Awaited<ReturnType<typeof chargerJoursFeries>>[number];

/**
 * Export des jours fériés d'une année (FMS lot 4, recette ; plan § 8).
 * `jour_ferie.gerer`, journalisé. Aucune donnée personnelle.
 */
export const GET = withAuthz("jour_ferie.gerer", async (request, { contexte }) => {
  const url = new URL(request.url);
  const annee = lireAnneeFeries(url.searchParams.get("annee"), new Date().getUTCFullYear());
  const lignes = await transactionPour(contexte, (tx) => chargerJoursFeries(tx, annee));
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Date", type: "date", valeur: (l) => l.date },
    { libelle: "Libellé", valeur: (l) => l.libelle, largeur: 30 },
    { libelle: "Canton", valeur: (l) => l.canton ?? "Toutes les entités", largeur: 20 },
  ];
  return repondreExport({
    contexte,
    ressource: "jour_ferie",
    format: lireFormat(url.searchParams),
    base: `jours-feries-${annee}`,
    feuille: "Jours fériés",
    colonnes,
    lignes,
    filtres: { annee: String(annee) },
  });
});
