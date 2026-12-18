import { withAuthz } from "@/lib/authz";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { formaterDate } from "@/lib/format";
import {
  filtreMandats,
  lignesCsvPortefeuille,
  lireFiltres,
  type LignePortefeuille,
} from "@/lib/mandats/portefeuille";
import { SELECTION_PORTEFEUILLE } from "@/lib/mandats/service";

/**
 * Export du portefeuille des mandats (FMS lot 1, étape 1.5 ; CSV et Excel
 * depuis le lot 2, étape 2.0) : mêmes filtres que l'écran, sans pagination ;
 * la base limite au périmètre de l'utilisateur. Permission `mandat.consulter`,
 * journalisé. Les colonnes restent celles de `lignesCsvPortefeuille`.
 */
export const GET = withAuthz("mandat.consulter", async (request, { db, contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltres(Object.fromEntries(url.searchParams));
  const mandats = await db.mandat.findMany({
    where: filtreMandats(filtres, utilisateur.id),
    select: SELECTION_PORTEFEUILLE,
    orderBy: [{ client: { nom: "asc" } }, { numero: "asc" }],
    take: PLAFOND_EXPORT,
  });
  const [entete = [], ...lignes] = lignesCsvPortefeuille(
    mandats as LignePortefeuille[],
    formaterDate,
  );
  const colonnes: Colonne<string[]>[] = entete.map((libelle, i) => ({
    libelle,
    valeur: (l) => l[i] ?? "",
    largeur: i === 1 || i >= 6 ? 30 : undefined,
  }));
  return repondreExport({
    contexte,
    ressource: "mandat",
    format: lireFormat(url.searchParams),
    base: "mandats",
    feuille: "Mandats",
    colonnes,
    lignes,
    filtres: { ...filtres, page: undefined },
  });
});
