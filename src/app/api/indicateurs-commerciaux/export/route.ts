import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { lireFiltresCockpit, parametresCockpit, periodeN1 } from "@/lib/cockpit/regles";
import { comparerDetails, synthese } from "@/lib/crm/indicateurs";
import { chargerIndicateursCommerciaux } from "@/lib/crm/service";
import { LIBELLES_STATUT_OPPORTUNITE } from "@/lib/opportunites/regles";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Ligne = {
  indicateur: string;
  detail: string;
  valeur: number | null;
  valeurN1: number | null;
  montant: number | null;
};

/**
 * Export des indicateurs commerciaux (FMS lot 5, étape 5.5 ; plan § 8) : une
 * ligne par indicateur et par détail (origine, motif, étape), avec l'année
 * précédente. `crm.consulter`, journalisé et plafonné.
 */
export const GET = withAuthz("crm.consulter", async (request, { contexte }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresCockpit(url.searchParams, aujourdhuiUtc());
  const { actuel, precedent } = await transactionPour(contexte, (tx) =>
    chargerIndicateursCommerciaux(tx, filtres),
  );
  const lignes: Ligne[] = [
    ...synthese(actuel, precedent).map((l) => {
      // Taux en pour cent, délais en jours : lisibles tels quels dans le tableur.
      const lire = (v: number | null | undefined) =>
        v === null || v === undefined
          ? null
          : l.format === "pourcent"
            ? Math.round(v * 1000) / 10
            : v;
      return {
        indicateur:
          l.format === "pourcent"
            ? `${l.libelle} (%)`
            : l.format === "jours"
              ? `${l.libelle} (jours)`
              : l.libelle,
        detail: "",
        valeur: lire(l.valeur),
        valeurN1: l.jour ? null : lire(l.valeurN1),
        montant: null,
      };
    }),
    ...comparerDetails(actuel.prospectsParOrigine, precedent.prospectsParOrigine).map((d) => ({
      indicateur: "Nouveaux prospects par origine",
      detail: d.cle,
      valeur: d.nombre,
      valeurN1: d.nombreN1,
      montant: null,
    })),
    ...comparerDetails(actuel.pertes, precedent.pertes).map((d) => ({
      indicateur: "Opportunités perdues par motif",
      detail: d.cle,
      valeur: d.nombre,
      valeurN1: d.nombreN1,
      montant: d.montant,
    })),
    ...actuel.pipeline.map((p) => ({
      indicateur: "Pipeline ouvert par étape (aujourd'hui)",
      detail: LIBELLES_STATUT_OPPORTUNITE[p.statut],
      valeur: p.nombre,
      valeurN1: null,
      montant: p.montant,
    })),
  ];
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Indicateur", valeur: (l) => l.indicateur, largeur: 36 },
    { libelle: "Détail", valeur: (l) => l.detail, largeur: 26 },
    { libelle: filtres.periode.libelle, type: "nombre", valeur: (l) => l.valeur },
    { libelle: periodeN1(filtres.periode).libelle, type: "nombre", valeur: (l) => l.valeurN1 },
    { libelle: "Montant (CHF)", type: "montant", valeur: (l) => l.montant },
  ];
  return repondreExport({
    contexte,
    ressource: "indicateurs_commerciaux",
    format: lireFormat(url.searchParams),
    base: "indicateurs-commerciaux",
    feuille: "Indicateurs commerciaux",
    colonnes,
    lignes,
    filtres: parametresCockpit({ periode: filtres.periode, entite: filtres.entite }),
  });
});
