import { ENTITES_UI } from "@/lib/auth/libelles";
import { withAuthz } from "@/lib/authz";
import {
  LIBELLES_STATUT_ECHEANCE,
  LIBELLES_TYPE_ECHEANCE,
  cleMois,
  schemaFiltresEcheances,
} from "@/lib/echeances/regles";
import {
  chargerEcheancesListe,
  chargerEcheancesMois,
  type EcheanceChargee,
} from "@/lib/echeances/service";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { aujourdhuiUtc } from "@/lib/taches/regles";

const COLONNES: Colonne<EcheanceChargee>[] = [
  { libelle: "Date", type: "date", valeur: (e) => e.date },
  { libelle: "Échéance", valeur: (e) => e.libelle, largeur: 36 },
  { libelle: "Type", valeur: (e) => LIBELLES_TYPE_ECHEANCE[e.type], largeur: 20 },
  { libelle: "Statut", valeur: (e) => LIBELLES_STATUT_ECHEANCE[e.statut] },
  { libelle: "N° client", valeur: (e) => e.client.numeroGroupe },
  { libelle: "Client", valeur: (e) => e.client.nom, largeur: 30 },
  { libelle: "Entité", valeur: (e) => ENTITES_UI[e.entite.code].libelle },
  {
    libelle: "Responsable",
    valeur: (e) => (e.responsable ? `${e.responsable.prenom} ${e.responsable.nom}` : ""),
    largeur: 22,
  },
];

/**
 * Export des échéances (FMS lot 2, étape 2.0) : la vue de l'écran (le mois
 * affiché, ou la liste à venir) avec ses filtres. Permission
 * `echeance.exporter`, journalisé ; RLS en plus.
 */
export const GET = withAuthz(
  "echeance.exporter",
  async (request, { db, contexte, utilisateur }) => {
    const url = new URL(request.url);
    const recherche = schemaFiltresEcheances.parse(Object.fromEntries(url.searchParams));
    const filtres = {
      entite: recherche.entite,
      type: recherche.type,
      responsable: recherche.responsable,
      statut: recherche.statut,
    };
    const aujourdhui = aujourdhuiUtc();
    const mois = recherche.mois ?? cleMois(aujourdhui);
    const lignes =
      recherche.vue === "mois"
        ? await chargerEcheancesMois(db, utilisateur, filtres, mois)
        : await chargerEcheancesListe(db, utilisateur, filtres, aujourdhui, PLAFOND_EXPORT);
    return repondreExport({
      contexte,
      ressource: "echeance",
      format: lireFormat(url.searchParams),
      base: recherche.vue === "mois" ? `echeances-${mois}` : "echeances",
      feuille: "Échéances",
      colonnes: COLONNES,
      lignes,
      filtres: { vue: recherche.vue, ...(recherche.vue === "mois" ? { mois } : {}), ...filtres },
    });
  },
);
