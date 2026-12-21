import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { nomCollaborateur } from "@/lib/format";
import {
  demandeEnRetard,
  LIBELLES_CANAL,
  LIBELLES_STATUT_DEMANDE,
  lireFiltresDemandes,
  parametresDemandes,
} from "@/lib/demandes/regles";
import { chargerDemandes } from "@/lib/demandes/service";
import { aujourdhuiUtc, LIBELLES_PRIORITE } from "@/lib/taches/regles";

type Ligne = Awaited<ReturnType<typeof chargerDemandes>>[number];

/**
 * Export des demandes clients (FMS lot 5, étape 5.2 ; plan § 8) : la liste
 * affichée, sous la RLS. `demande.saisir`, journalisé, plafonné.
 */
export const GET = withAuthz("demande.saisir", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresDemandes(url.searchParams);
  const aujourdhui = aujourdhuiUtc();
  const lignes = await transactionPour(contexte, (tx) =>
    chargerDemandes(tx, utilisateur.id, filtres, aujourdhui, PLAFOND_EXPORT),
  );
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Reçue le", type: "date", valeur: (l) => l.recueLe },
    { libelle: "Échéance", type: "date", valeur: (l) => l.echeance },
    { libelle: "En retard", valeur: (l) => (demandeEnRetard(l, aujourdhui) ? "Oui" : "Non") },
    { libelle: "N° client", valeur: (l) => l.client.numeroGroupe },
    { libelle: "Client", valeur: (l) => l.client.nom, largeur: 30 },
    { libelle: "Entité", valeur: (l) => ENTITES_UI[l.entite.code].libelle },
    { libelle: "Mandat", valeur: (l) => l.mandat?.numero ?? "" },
    { libelle: "Catégorie", valeur: (l) => l.categorie.libelle, largeur: 24 },
    { libelle: "Objet", valeur: (l) => l.objet, largeur: 40 },
    { libelle: "Canal", valeur: (l) => LIBELLES_CANAL[l.canal] },
    { libelle: "Priorité", valeur: (l) => LIBELLES_PRIORITE[l.priorite] },
    { libelle: "Responsable", valeur: (l) => nomCollaborateur(l.responsable), largeur: 24 },
    { libelle: "Statut", valeur: (l) => LIBELLES_STATUT_DEMANDE[l.statut], largeur: 20 },
    { libelle: "Répondue le", type: "dateHeure", valeur: (l) => l.reponduLe },
    { libelle: "Tâche liée", valeur: (l) => (l.tache ? "Oui" : "Non") },
  ];
  return repondreExport({
    contexte,
    ressource: "demande_client",
    format: lireFormat(url.searchParams),
    base: "demandes-clients",
    feuille: "Demandes",
    colonnes,
    lignes,
    filtres: parametresDemandes(filtres),
  });
});
