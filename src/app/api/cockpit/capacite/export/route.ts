import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import {
  celluleGrille,
  heuresDecimales,
  lireFiltresGrille,
  type SemaineCapacite,
} from "@/lib/capacite/regles";
import { chargerGrille } from "@/lib/capacite/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Ligne = SemaineCapacite & { nom: string; prenom: string; equipe: string | null };

/**
 * Export de la grille de capacité (FMS lot 4, étape 4.1) : une ligne par
 * personne et par semaine, en heures. `capacite.exporter`, journalisé ;
 * `app_capacite` ne rend que les personnes visibles, sans motif d'absence.
 */
export const GET = withAuthz("capacite.exporter", async (request, { contexte }) => {
  const url = new URL(request.url);
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresGrille(Object.fromEntries(url.searchParams), aujourdhui);
  const { lignes: grille, seuils } = await transactionPour(contexte, (tx) =>
    chargerGrille(tx, filtres, aujourdhui),
  );
  const lignes: Ligne[] = grille.flatMap((p) =>
    [...p.semaines.values()].map((s) => ({ ...s, nom: p.nom, prenom: p.prenom, equipe: p.equipe })),
  );
  const h = (libelle: string, valeur: (l: Ligne) => number): Colonne<Ligne> => ({
    libelle,
    type: "nombre",
    valeur: (l) => heuresDecimales(valeur(l)),
  });
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Collaborateur", valeur: (l) => `${l.nom} ${l.prenom}`, largeur: 26 },
    { libelle: "Équipe", valeur: (l) => l.equipe ?? "", largeur: 22 },
    { libelle: "Semaine du", type: "date", valeur: (l) => l.semaine },
    h("Capacité (h)", (l) => l.capacite),
    h("Jours fériés déduits (h)", (l) => l.feries),
    h("Absences déduites (h)", (l) => l.absences),
    h("Clients validées (h)", (l) => l.clientsValides),
    h("Clients en attente (h)", (l) => l.clientsAutres),
    h("Interne validées (h)", (l) => l.interneValides),
    h("Interne en attente (h)", (l) => l.interneAutres),
    h("Charge prévue (h)", (l) => l.prevues),
    { libelle: "Tâches sans temps prévu", type: "entier", valeur: (l) => l.tachesSansPrevision },
    {
      libelle: "Mesure",
      valeur: (l) =>
        celluleGrille(l, l.semaine, aujourdhui, seuils).nature === "realise"
          ? "Occupation"
          : "Charge prévue",
    },
    {
      libelle: "Taux (%)",
      type: "nombre",
      valeur: (l) => {
        const part = celluleGrille(l, l.semaine, aujourdhui, seuils).part;
        return part === null ? null : Math.round(part * 1000) / 10;
      },
    },
    {
      libelle: "Surcharge",
      valeur: (l) => (celluleGrille(l, l.semaine, aujourdhui, seuils).surcharge ? "oui" : ""),
    },
  ];
  const iso = filtres.debut.toISOString().slice(0, 10);
  return repondreExport({
    contexte,
    ressource: "capacite",
    format: lireFormat(url.searchParams),
    base: `capacite-${iso}`,
    feuille: "Capacité",
    colonnes,
    lignes,
    filtres: { debut: iso, equipe: filtres.equipe, entite: filtres.entite },
  });
});
