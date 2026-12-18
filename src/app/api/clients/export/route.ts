import { withAuthz } from "@/lib/authz";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { rechercherClients, type LigneClient } from "@/lib/clients/liste";
import { lireParametresListe } from "@/lib/clients/recherche";
import { LIBELLES_STATUT_CLIENT } from "@/lib/clients/referentiels";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { LIBELLES_NIVEAU } from "@/lib/potentiel/score";

const COLONNES: Colonne<LigneClient>[] = [
  { libelle: "N° groupe", valeur: (c) => c.numeroGroupe, largeur: 12 },
  { libelle: "Nom", valeur: (c) => c.nom, largeur: 32 },
  { libelle: "Type", valeur: (c) => (c.type === "personne" ? "Personne" : "Société") },
  { libelle: "Statut", valeur: (c) => LIBELLES_STATUT_CLIENT[c.statut] },
  { libelle: "NPA", valeur: (c) => c.npa },
  { libelle: "Localité", valeur: (c) => c.localite, largeur: 20 },
  { libelle: "E-mail", valeur: (c) => c.email, largeur: 28 },
  { libelle: "IDE", valeur: (c) => c.ide, largeur: 18 },
  {
    libelle: "Entités",
    valeur: (c) => c.entites.map((e) => ENTITES_UI[e.code].libelle).join(", "),
    largeur: 28,
  },
  {
    libelle: "Conseillers principaux",
    valeur: (c) =>
      c.conseillers.map((p) => `${p.prenom} ${p.nom} (${ENTITES_UI[p.entite].libelle})`).join(", "),
    largeur: 40,
  },
  { libelle: "Potentiel", valeur: (c) => LIBELLES_NIVEAU[c.potentiel.niveau] },
];

/**
 * Export de la liste des clients (FMS lot 2, étape 2.0) : mêmes paramètres que
 * l'écran, sans pagination ; la base limite au périmètre de l'utilisateur.
 * Permission `client.exporter`, journalisé.
 */
export const GET = withAuthz("client.exporter", async (request, { contexte }) => {
  const url = new URL(request.url);
  const params = lireParametresListe({
    ...Object.fromEntries(url.searchParams),
    page: "1",
  });
  const { lignes } = await rechercherClients(contexte, params, PLAFOND_EXPORT);
  return repondreExport({
    contexte,
    ressource: "client",
    format: lireFormat(url.searchParams),
    base: "clients",
    feuille: "Clients",
    colonnes: COLONNES,
    lignes,
    filtres: { ...params, page: undefined },
  });
});
