import { withAuthz } from "@/lib/authz";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { LIBELLES_MODE_FACTURATION, LIBELLES_STATUT_MANDAT } from "@/lib/mandats/regles";
import { libelleEtat, lireFiltresRentabilite } from "@/lib/finances/regles";
import {
  chargerPortefeuille,
  chargerSeuils,
  lire,
  type LigneRentabilite,
} from "@/lib/finances/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

/**
 * Export de la rentabilité des mandats (FMS lot 3, étape 3.3). Permission
 * `finances.exporter` (direction), journalisé ; coût interne et marge vides
 * sans `rentabilite.consulter` (la base les retient) ; jamais de coût par
 * personne.
 */
export const GET = withAuthz("finances.exporter", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresRentabilite(url.searchParams, aujourdhuiUtc());
  const [lignes, seuils] = await lire(utilisateur, (tx) =>
    Promise.all([chargerPortefeuille(tx, filtres, PLAFOND_EXPORT), chargerSeuils(tx)]),
  );
  const h = (m: number | null) => (m === null ? null : m / 60);
  const colonnes: Colonne<LigneRentabilite>[] = [
    { libelle: "Année", type: "entier", valeur: () => filtres.annee },
    { libelle: "N° mandat", valeur: (l) => l.mandat.numero },
    { libelle: "Statut du mandat", valeur: (l) => LIBELLES_STATUT_MANDAT[l.mandat.statut] },
    { libelle: "Entité", valeur: (l) => ENTITES_UI[l.mandat.entite.code].libelle },
    { libelle: "N° client", valeur: (l) => l.mandat.client.numeroGroupe },
    { libelle: "Client", valeur: (l) => l.mandat.client.nom, largeur: 28 },
    {
      libelle: "Responsable",
      valeur: (l) => {
        const r = l.mandat.membres[0]?.utilisateur;
        return r ? `${r.prenom} ${r.nom}` : "";
      },
      largeur: 22,
    },
    {
      libelle: "Facturation",
      valeur: (l) =>
        l.mandat.modeFacturation ? LIBELLES_MODE_FACTURATION[l.mandat.modeFacturation] : "",
    },
    { libelle: "Heures budgétées", type: "nombre", valeur: (l) => h(l.budget.minutes) },
    { libelle: "Honoraires prévus", type: "montant", valeur: (l) => l.budget.montant },
    { libelle: "Heures validées", type: "nombre", valeur: (l) => h(l.sommes.minutesValidees) },
    { libelle: "Heures soumises", type: "nombre", valeur: (l) => h(l.sommes.minutesSoumises) },
    { libelle: "Valeur du temps", type: "montant", valeur: (l) => l.sommes.valeurTemps },
    { libelle: "Heures sans tarif", type: "nombre", valeur: (l) => h(l.sommes.minutesSansTarif) },
    { libelle: "Honoraires facturés", type: "montant", valeur: (l) => l.sommes.honoraires },
    { libelle: "Coût interne", type: "montant", valeur: (l) => l.sommes.coutInterne },
    { libelle: "Heures sans coût", type: "nombre", valeur: (l) => h(l.sommes.minutesSansCout) },
    { libelle: "Marge", type: "montant", valeur: (l) => l.indicateurs.marge },
    {
      libelle: "Marge (%)",
      type: "nombre",
      valeur: (l) =>
        l.indicateurs.margePourcent === null
          ? null
          : Math.round(l.indicateurs.margePourcent * 1000) / 10,
    },
    {
      libelle: "Réalisation (%)",
      type: "nombre",
      valeur: (l) =>
        l.indicateurs.realisation === null
          ? null
          : Math.round(l.indicateurs.realisation * 1000) / 10,
    },
    { libelle: "Budget", valeur: (l) => libelleEtat(l.indicateurs.etat, seuils) },
  ];
  return repondreExport({
    contexte,
    ressource: "rentabilite",
    format: lireFormat(url.searchParams),
    base: `rentabilite-${filtres.annee}`,
    feuille: `Rentabilité ${filtres.annee}`,
    colonnes,
    lignes,
    filtres,
  });
});
