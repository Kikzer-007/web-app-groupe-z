import { ENTITES_UI } from "@/lib/auth/libelles";
import { withAuthz } from "@/lib/authz";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { bornesMois, cleMois } from "@/lib/echeances/regles";
import {
  aujourdhuiUtc,
  LIBELLES_PRIORITE,
  LIBELLES_STATUT_TACHE,
  STATUTS_NON_CLOS,
} from "@/lib/taches/regles";
import { chargerTachesVue } from "@/lib/taches/service";
import { filtresActifs, lireFiltresTaches, parametresFiltres } from "@/lib/taches/vues";

const SELECTION = {
  titre: true,
  statut: true,
  priorite: true,
  echeance: true,
  termineeLe: true,
  createdAt: true,
  dureePrevueMinutes: true,
  attenteClientDepuis: true,
  client: { select: { numeroGroupe: true, nom: true } },
  entite: { select: { code: true } },
  responsable: { select: { prenom: true, nom: true } },
  creePar: { select: { prenom: true, nom: true } },
  processusId: true,
} as const;

type Ligne = {
  titre: string;
  statut: keyof typeof LIBELLES_STATUT_TACHE;
  priorite: keyof typeof LIBELLES_PRIORITE;
  echeance: Date | null;
  termineeLe: Date | null;
  createdAt: Date;
  dureePrevueMinutes: number | null;
  attenteClientDepuis: Date | null;
  client: { numeroGroupe: string; nom: string } | null;
  entite: { code: keyof typeof ENTITES_UI } | null;
  responsable: { prenom: string; nom: string } | null;
  creePar: { prenom: string; nom: string } | null;
  processusId: string | null;
};
const nom = (p: { prenom: string; nom: string } | null) => (p ? `${p.prenom} ${p.nom}` : "");

const COLONNES: Colonne<Ligne>[] = [
  { libelle: "Tâche", valeur: (t) => t.titre, largeur: 40 },
  { libelle: "Statut", valeur: (t) => LIBELLES_STATUT_TACHE[t.statut] },
  { libelle: "Priorité", valeur: (t) => LIBELLES_PRIORITE[t.priorite] },
  { libelle: "Échéance", type: "date", valeur: (t) => t.echeance },
  {
    libelle: "Durée prévue (h)",
    type: "nombre",
    valeur: (t) => (t.dureePrevueMinutes === null ? null : t.dureePrevueMinutes / 60),
  },
  { libelle: "Chez le client depuis", type: "date", valeur: (t) => t.attenteClientDepuis },
  { libelle: "N° client", valeur: (t) => t.client?.numeroGroupe },
  { libelle: "Client", valeur: (t) => t.client?.nom, largeur: 30 },
  { libelle: "Entité", valeur: (t) => (t.entite ? ENTITES_UI[t.entite.code].libelle : "Groupe") },
  { libelle: "Responsable", valeur: (t) => nom(t.responsable), largeur: 22 },
  {
    libelle: "Créée par",
    valeur: (t) => (t.creePar ? nom(t.creePar) : t.processusId ? "Processus" : "Règle"),
    largeur: 22,
  },
  { libelle: "Créée le", type: "date", valeur: (t) => t.createdAt },
  { libelle: "Terminée le", type: "date", valeur: (t) => t.termineeLe },
];

/**
 * Export des tâches (FMS lot 2, étapes 2.0 et 2.2) : sans filtre, les miennes
 * et celles que j'ai confiées, non closes (en attente comprises) ; sinon les
 * tâches de la vue et des filtres de l'écran (`vue`, `portee`, `responsable`…,
 * `mois` pour le calendrier). Permission `tache.exporter`, journalisé ; RLS en plus.
 */
export const GET = withAuthz("tache.exporter", async (request, { db, contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresTaches(url.searchParams);
  const vue = filtres.vue ?? "liste";
  const aujourdhui = aujourdhuiUtc();
  const lignes =
    vue === "liste" && !filtresActifs(filtres)
      ? await db.tache.findMany({
          where: {
            OR: [{ responsableId: utilisateur.id }, { creeParId: utilisateur.id }],
            statut: { in: [...STATUTS_NON_CLOS] },
          },
          select: SELECTION,
          orderBy: [{ echeance: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
          take: PLAFOND_EXPORT,
        })
      : await chargerTachesVue(db, utilisateur.id, filtres, {
          vue,
          aujourdhui,
          bornes:
            vue === "calendrier" ? bornesMois(filtres.mois ?? cleMois(aujourdhui)) : undefined,
          plafond: PLAFOND_EXPORT,
        });
  return repondreExport({
    contexte,
    ressource: "tache",
    format: lireFormat(url.searchParams),
    base: "taches",
    feuille: "Tâches",
    colonnes: COLONNES,
    lignes: lignes as Ligne[],
    filtres: { vue, ...parametresFiltres(filtres) },
  });
});
