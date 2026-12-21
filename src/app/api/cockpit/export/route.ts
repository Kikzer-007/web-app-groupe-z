import { withAuthz } from "@/lib/authz";
import {
  ACTIONS,
  derives,
  LIBELLES_GROUPES,
  lireFiltresCockpit,
  periodeClose,
  periodeN1,
  TUILES,
  type ContexteTuile,
  type FormatIndicateur,
} from "@/lib/cockpit/regles";
import { chargerCockpit } from "@/lib/cockpit/service";
import { transactionPour } from "@/lib/db";
import { lireFormat, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Ligne = {
  groupe: string;
  indicateur: string;
  unite: string;
  periode: string;
  valeur: number | null;
  periodeN1: string;
  valeurN1: number | null;
};

const UNITES: Record<FormatIndicateur, string> = {
  nombre: "nombre",
  heures: "heures",
  chf: "CHF",
  pourcent: "%",
};

/** Valeur brute pour le tableur : heures décimales, pour cent, francs. */
function brute(v: number | null | undefined, format: FormatIndicateur): number | null {
  if (v === null || v === undefined) return null;
  if (format === "heures") return Math.round((v / 60) * 100) / 100;
  if (format === "pourcent") return Math.round(v * 1000) / 10;
  return Math.round(v * 100) / 100;
}

/**
 * Export du Cockpit (FMS lot 4, étape 4.2 ; plan § 9) : une ligne par
 * indicateur, avec sa période et la même période de l'année précédente,
 * puis ce qui attend une décision. `cockpit.consulter` (direction),
 * journalisé ; des totaux seulement.
 */
export const GET = withAuthz("cockpit.consulter", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresCockpit(url.searchParams, aujourdhui);
  const cockpit = await transactionPour(contexte, (tx) =>
    chargerCockpit(tx, utilisateur, filtres, aujourdhui),
  );
  const n1 = periodeN1(filtres.periode);
  const lignes: Ligne[] = [];
  if (cockpit) {
    const actuel: ContexteTuile = {
      totaux: cockpit.totaux,
      derives: derives(cockpit.totaux, periodeClose(filtres.periode, aujourdhui)),
      enSurcharge: cockpit.enSurcharge,
      sousOccupees: cockpit.sousOccupees,
    };
    const precedent: ContexteTuile = {
      totaux: cockpit.totauxN1,
      derives: derives(cockpit.totauxN1, periodeClose(n1, aujourdhui)),
      enSurcharge: 0,
      sousOccupees: 0,
    };
    for (const t of TUILES) {
      const v = t.valeur(actuel);
      if (v === undefined) continue;
      lignes.push({
        groupe: LIBELLES_GROUPES[t.groupe],
        indicateur: t.libelle,
        unite: UNITES[t.format],
        periode: t.periode ? filtres.periode.libelle : "aujourd'hui",
        valeur: brute(v, t.format),
        periodeN1: t.periode ? n1.libelle : "",
        valeurN1: t.periode ? brute(t.valeur(precedent), t.format) : null,
      });
    }
    for (const a of ACTIONS) {
      const n = cockpit.totaux[a.cle];
      if (n === undefined) continue;
      lignes.push({
        groupe: "À décider",
        indicateur: a.libelle(2).replace(/^2 /, ""),
        unite: "nombre",
        periode: "aujourd'hui",
        valeur: n,
        periodeN1: "",
        valeurN1: null,
      });
    }
  }
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Groupe", valeur: (l) => l.groupe, largeur: 14 },
    { libelle: "Indicateur", valeur: (l) => l.indicateur, largeur: 60 },
    { libelle: "Unité", valeur: (l) => l.unite, largeur: 9 },
    { libelle: "Période", valeur: (l) => l.periode, largeur: 22 },
    { libelle: "Valeur", type: "nombre", valeur: (l) => l.valeur },
    { libelle: "Année précédente", valeur: (l) => l.periodeN1, largeur: 22 },
    { libelle: "Valeur année précédente", type: "nombre", valeur: (l) => l.valeurN1 },
  ];
  return repondreExport({
    contexte,
    ressource: "cockpit",
    format: lireFormat(url.searchParams),
    base: `cockpit-${filtres.periode.code}`,
    feuille: "Cockpit",
    colonnes,
    lignes,
    filtres: { periode: filtres.periode.code, entite: filtres.entite, equipe: filtres.equipe },
  });
});
