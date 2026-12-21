import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { nomCollaborateur } from "@/lib/format";
import { LIBELLES_RESULTAT, lireFiltresQualite, parametresQualite } from "@/lib/qualite/regles";
import { chargerControles } from "@/lib/qualite/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Ligne = Awaited<ReturnType<typeof chargerControles>>[number];

/**
 * Export des contrôles d'une période (FMS lot 5, étape 5.1 ; plan § 8).
 * `qualite.exporter`, journalisé, plafonné ; la RLS borne aux entités.
 */
export const GET = withAuthz("qualite.exporter", async (request, { contexte }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresQualite(url.searchParams, aujourdhuiUtc());
  const lignes = await transactionPour(contexte, (tx) =>
    chargerControles(tx, filtres, PLAFOND_EXPORT),
  );
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Date", type: "date", valeur: (l) => l.createdAt },
    {
      libelle: "Tâche",
      valeur: (l) => l.tache?.titre ?? (l.clientEfface ? "Client effacé" : ""),
      largeur: 40,
    },
    { libelle: "Mandat", valeur: (l) => l.mandat?.numero ?? "" },
    { libelle: "Client", valeur: (l) => l.mandat?.client.nom ?? "", largeur: 30 },
    { libelle: "Prestation", valeur: (l) => l.prestation?.libelle ?? "", largeur: 24 },
    { libelle: "Liste de contrôle", valeur: (l) => l.checklistLibelle ?? "", largeur: 28 },
    { libelle: "Contrôleur", valeur: (l) => nomCollaborateur(l.controleur), largeur: 24 },
    { libelle: "Résultat", valeur: (l) => LIBELLES_RESULTAT[l.resultat] },
    { libelle: "Anomalies", type: "entier", valeur: (l) => l._count.anomalies },
  ];
  return repondreExport({
    contexte,
    ressource: "controle",
    format: lireFormat(url.searchParams),
    base: `controles-${filtres.periode.code}`,
    feuille: "Contrôles",
    colonnes,
    lignes,
    filtres: parametresQualite(filtres),
  });
});
