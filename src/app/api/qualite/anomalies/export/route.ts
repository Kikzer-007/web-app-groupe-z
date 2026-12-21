import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import {
  LIBELLES_GRAVITE,
  LIBELLES_STATUT_ANOMALIE,
  lireFiltresQualite,
  parametresQualite,
} from "@/lib/qualite/regles";
import { chargerAnomalies } from "@/lib/qualite/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Ligne = Awaited<ReturnType<typeof chargerAnomalies>>[number];

/**
 * Export des anomalies d'une période (FMS lot 5, étape 5.1 ; plan § 8) : la
 * cause, la gravité, le statut ; aucune colonne de personne (principe 3).
 * `qualite.exporter`, journalisé, plafonné.
 */
export const GET = withAuthz("qualite.exporter", async (request, { contexte }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresQualite(url.searchParams, aujourdhuiUtc());
  const lignes = await transactionPour(contexte, (tx) =>
    chargerAnomalies(tx, filtres, PLAFOND_EXPORT, false),
  );
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Relevée le", type: "date", valeur: (l) => l.createdAt },
    { libelle: "Cause", valeur: (l) => l.cause.libelle, largeur: 24 },
    { libelle: "Gravité", valeur: (l) => LIBELLES_GRAVITE[l.gravite] },
    { libelle: "Point", valeur: (l) => l.controlePoint?.libelle ?? "", largeur: 40 },
    { libelle: "Description", valeur: (l) => l.description ?? "", largeur: 40 },
    { libelle: "Statut", valeur: (l) => LIBELLES_STATUT_ANOMALIE[l.statut] },
    { libelle: "Traitée le", type: "date", valeur: (l) => l.traiteeLe },
    { libelle: "Tâche", valeur: (l) => l.controle.tache?.titre ?? "", largeur: 40 },
    { libelle: "Mandat", valeur: (l) => l.controle.mandat?.numero ?? "" },
    { libelle: "Prestation", valeur: (l) => l.controle.prestation?.libelle ?? "", largeur: 24 },
  ];
  return repondreExport({
    contexte,
    ressource: "anomalie",
    format: lireFormat(url.searchParams),
    base: `anomalies-${filtres.periode.code}`,
    feuille: "Anomalies",
    colonnes,
    lignes,
    filtres: parametresQualite(filtres),
  });
});
