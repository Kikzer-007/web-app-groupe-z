import { ENTITES_UI } from "@/lib/auth/libelles";
import { withAuthz } from "@/lib/authz";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import {
  LIBELLES_ORIGINE,
  LIBELLES_STATUT_OPPORTUNITE,
  schemaFiltres,
  type CarteOpportunite,
} from "@/lib/opportunites/regles";
import { chargerPipeline } from "@/lib/opportunites/service";

const COLONNES: Colonne<CarteOpportunite>[] = [
  { libelle: "Opportunité", valeur: (o) => o.titre, largeur: 36 },
  { libelle: "Statut", valeur: (o) => LIBELLES_STATUT_OPPORTUNITE[o.statut] },
  { libelle: "N° client", valeur: (o) => o.titulaire.numero ?? "" },
  { libelle: "Client ou prospect", valeur: (o) => o.titulaire.nom, largeur: 30 },
  { libelle: "Prospect", valeur: (o) => (o.titulaire.prospectId ? "Oui" : "Non") },
  { libelle: "Entité", valeur: (o) => ENTITES_UI[o.entite].libelle },
  { libelle: "Service", valeur: (o) => o.serviceLibelle, largeur: 24 },
  { libelle: "Origine", valeur: (o) => LIBELLES_ORIGINE[o.origine], largeur: 18 },
  { libelle: "Montant estimé (CHF)", type: "montant", valeur: (o) => o.montantEstime },
  { libelle: "Âge (jours)", type: "entier", valeur: (o) => o.ageJours },
  {
    libelle: "Suivi le",
    type: "date",
    valeur: (o) => (o.echeanceSuivi ? new Date(`${o.echeanceSuivi}T12:00:00Z`) : null),
  },
  { libelle: "Responsable", valeur: (o) => o.responsable, largeur: 22 },
  { libelle: "Recommandée par", valeur: (o) => o.recommandePar, largeur: 22 },
  { libelle: "Motif de perte", valeur: (o) => o.motifPerte, largeur: 30 },
];

/**
 * Export du pipeline (FMS lot 2, étape 2.0) : toutes les colonnes et les
 * opportunités perdues, avec les filtres de l'écran. Permission
 * `opportunite.exporter`, journalisé ; RLS en plus.
 */
export const GET = withAuthz(
  "opportunite.exporter",
  async (request, { db, contexte, utilisateur }) => {
    const url = new URL(request.url);
    const recherche = schemaFiltres.parse(Object.fromEntries(url.searchParams));
    const filtres = {
      entite: recherche.entite,
      responsable: recherche.responsable,
      service: recherche.service,
      origine: recherche.origine,
    };
    const pipeline = await chargerPipeline(db, utilisateur, filtres);
    const lignes = [...pipeline.colonnes.flatMap((c) => c.cartes), ...pipeline.perdues].slice(
      0,
      PLAFOND_EXPORT,
    );
    return repondreExport({
      contexte,
      ressource: "opportunite",
      format: lireFormat(url.searchParams),
      base: "pipeline",
      feuille: "Pipeline",
      colonnes: COLONNES,
      lignes,
      filtres,
    });
  },
);
