import { withAuthz } from "@/lib/authz";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import {
  compterAvancement,
  LIBELLES_ETAT_ETAPE,
  lireFiltresAvancement,
  parametresAvancement,
} from "@/lib/processus/avancement";
import { libellePeriode, LIBELLES_STATUT_PROCESSUS } from "@/lib/processus/regles";
import {
  chargerAvancement,
  chargerModelesSuivis,
  lire,
  type LigneAvancement,
} from "@/lib/processus/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

const nom = (p: { prenom: string; nom: string } | null | undefined) =>
  p ? `${p.prenom} ${p.nom}` : "";

/**
 * Export de l'avancement des processus (FMS lot 2, étape 2.4) : mêmes
 * filtres que l'écran ; une colonne d'état et une d'échéance par étape.
 * Permission `tache.exporter`, journalisé ; RLS en plus.
 */
export const GET = withAuthz("tache.exporter", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresAvancement(url.searchParams);
  const aujourdhui = aujourdhuiUtc();
  const { modele, lignes } = await lire(utilisateur, async (tx) => {
    const modeles = await chargerModelesSuivis(tx);
    const choisi = modeles.find((m) => m.id === filtres.modele) ?? modeles[0] ?? null;
    return {
      modele: choisi,
      lignes: choisi
        ? await chargerAvancement(tx, choisi.id, filtres, { aujourdhui, plafond: PLAFOND_EXPORT })
        : [],
    };
  });
  const etapes = modele?.etapes ?? [];
  const etat = (l: LigneAvancement, etapeId: string) => l.etats.get(etapeId) ?? "absente";
  const colonnes: Colonne<LigneAvancement>[] = [
    { libelle: "N° client", valeur: (l) => l.mandat.client.numeroGroupe },
    { libelle: "Client", valeur: (l) => l.mandat.client.nom, largeur: 30 },
    { libelle: "N° mandat", valeur: (l) => l.mandat.numero },
    { libelle: "Période", valeur: (l) => libellePeriode(l.periode), largeur: 20 },
    { libelle: "Statut", valeur: (l) => LIBELLES_STATUT_PROCESSUS[l.statut] },
    { libelle: "Responsable du mandat", valeur: (l) => nom(l.responsable), largeur: 22 },
    {
      libelle: "Étapes faites",
      type: "entier",
      valeur: (l) => compterAvancement(etapes.map((e) => etat(l, e.id))).faites,
    },
    {
      libelle: "Étapes prévues",
      type: "entier",
      valeur: (l) => compterAvancement(etapes.map((e) => etat(l, e.id))).total,
    },
    ...etapes.flatMap((e): Colonne<LigneAvancement>[] => [
      {
        libelle: `${e.ordre}. ${e.titre}`,
        valeur: (l) => LIBELLES_ETAT_ETAPE[etat(l, e.id)],
        largeur: 18,
      },
      {
        libelle: `${e.ordre}. Échéance`,
        type: "date",
        valeur: (l) => l.parEtape.get(e.id)?.echeance ?? null,
      },
    ]),
  ];
  return repondreExport({
    contexte,
    ressource: "processus",
    format: lireFormat(url.searchParams),
    base: modele ? `avancement-${modele.libelle}` : "avancement",
    feuille: "Avancement",
    colonnes,
    lignes,
    filtres: { ...parametresAvancement(filtres), modele: modele?.id },
  });
});
