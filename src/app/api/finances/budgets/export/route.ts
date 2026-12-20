import { withAuthz } from "@/lib/authz";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { LIBELLES_MODE_FACTURATION, LIBELLES_STATUT_MANDAT } from "@/lib/mandats/regles";
import { lireFiltresBudgets, tarifRetenu } from "@/lib/finances/regles";
import { chargerBudgets, lire, type LigneBudgetListe } from "@/lib/finances/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

/**
 * Export des budgets de l'année (FMS lot 3, étape 3.0) : filtres année et
 * entité. Permission `finances.exporter` (direction), journalisé ; la RLS
 * borne les lignes aux mandats visibles.
 */
export const GET = withAuthz("finances.exporter", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresBudgets(url.searchParams, aujourdhuiUtc());
  const lignes = await lire(utilisateur, (tx) => chargerBudgets(tx, filtres, PLAFOND_EXPORT));
  const responsable = (l: LigneBudgetListe) => {
    const r = l.mandat.membres[0]?.utilisateur;
    return r ? `${r.prenom} ${r.nom}` : "";
  };
  const colonnes: Colonne<LigneBudgetListe>[] = [
    { libelle: "Année", type: "entier", valeur: (l) => l.annee },
    { libelle: "N° mandat", valeur: (l) => l.mandat.numero },
    { libelle: "Statut du mandat", valeur: (l) => LIBELLES_STATUT_MANDAT[l.mandat.statut] },
    { libelle: "Entité", valeur: (l) => ENTITES_UI[l.mandat.entite.code].libelle },
    { libelle: "N° client", valeur: (l) => l.mandat.client.numeroGroupe },
    { libelle: "Client", valeur: (l) => l.mandat.client.nom, largeur: 28 },
    { libelle: "Responsable", valeur: responsable, largeur: 22 },
    {
      libelle: "Facturation",
      valeur: (l) =>
        l.mandat.modeFacturation ? LIBELLES_MODE_FACTURATION[l.mandat.modeFacturation] : "",
    },
    {
      libelle: "Prestation",
      valeur: (l) => l.prestation?.libelle ?? "Tout le mandat",
      largeur: 24,
    },
    {
      libelle: "Heures budgétées",
      type: "nombre",
      valeur: (l) => (l.minutes === null ? null : l.minutes / 60),
    },
    {
      libelle: "Honoraires prévus",
      type: "montant",
      valeur: (l) => (l.montant === null ? null : Number(l.montant.toString())),
    },
    {
      libelle: "Tarif horaire retenu",
      type: "montant",
      valeur: (l) => tarifRetenu(l, l.prestation),
    },
    { libelle: "Remarque", valeur: (l) => l.remarque ?? "", largeur: 30 },
  ];
  return repondreExport({
    contexte,
    ressource: "budgets",
    format: lireFormat(url.searchParams),
    base: `budgets-${filtres.annee}`,
    feuille: `Budgets ${filtres.annee}`,
    colonnes,
    lignes,
    filtres,
  });
});
