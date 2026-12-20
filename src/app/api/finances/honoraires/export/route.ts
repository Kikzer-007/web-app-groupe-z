import { withAuthz } from "@/lib/authz";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { LIBELLES_STATUT_HONORAIRE, lireFiltresHonoraires } from "@/lib/finances/regles";
import { chargerHonoraires, lire, type LigneHonoraireListe } from "@/lib/finances/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

/**
 * Export des honoraires de l'année (FMS lot 3, étape 3.1) : filtres année,
 * entité, statut. Permission `finances.exporter` (direction), journalisé ;
 * la RLS borne les lignes aux mandats visibles.
 */
export const GET = withAuthz("finances.exporter", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresHonoraires(url.searchParams, aujourdhuiUtc());
  const lignes = await lire(utilisateur, (tx) => chargerHonoraires(tx, filtres, PLAFOND_EXPORT));
  const colonnes: Colonne<LigneHonoraireListe>[] = [
    { libelle: "Date de facture", type: "date", valeur: (l) => l.dateFacture },
    { libelle: "N° de facture", valeur: (l) => l.numeroFacture ?? "" },
    { libelle: "Entité", valeur: (l) => ENTITES_UI[l.entite.code].libelle },
    { libelle: "N° mandat", valeur: (l) => l.mandat?.numero ?? "" },
    { libelle: "N° client", valeur: (l) => l.mandat?.client.numeroGroupe ?? "" },
    {
      libelle: "Client",
      valeur: (l) => (l.mandat ? l.mandat.client.nom : "Client effacé"),
      largeur: 28,
    },
    {
      libelle: "Responsable",
      valeur: (l) => {
        const r = l.mandat?.membres[0]?.utilisateur;
        return r ? `${r.prenom} ${r.nom}` : "";
      },
      largeur: 22,
    },
    {
      libelle: "Prestation",
      valeur: (l) => l.prestation?.libelle ?? "Tout le mandat",
      largeur: 24,
    },
    { libelle: "Période du", type: "date", valeur: (l) => l.periodeDu },
    { libelle: "Période au", type: "date", valeur: (l) => l.periodeAu },
    { libelle: "Montant HT", type: "montant", valeur: (l) => Number(l.montant.toString()) },
    { libelle: "Statut", valeur: (l) => LIBELLES_STATUT_HONORAIRE[l.statut] },
    { libelle: "Source", valeur: (l) => (l.source === "import" ? "Import" : "Saisie") },
    { libelle: "Remarque", valeur: (l) => l.remarque ?? "", largeur: 30 },
  ];
  return repondreExport({
    contexte,
    ressource: "honoraires",
    format: lireFormat(url.searchParams),
    base: `honoraires-${filtres.annee}`,
    feuille: `Honoraires ${filtres.annee}`,
    colonnes,
    lignes,
    filtres,
  });
});
