import { withAuthz } from "@/lib/authz";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { transactionPour } from "@/lib/db";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { nomCollaborateur } from "@/lib/format";
import {
  LIBELLES_STATUT_OFFRE,
  LIBELLES_UNITE,
  lireFiltresOffres,
  offreARelancer,
  parametresOffres,
} from "@/lib/offres/regles";
import { chargerLignesOffres, chargerOffres } from "@/lib/offres/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Offre = Awaited<ReturnType<typeof chargerOffres>>[number];
type Ligne = Awaited<ReturnType<typeof chargerLignesOffres>>[number];

const titulaire = (o: Offre) =>
  o.opportunite.client?.nom ?? o.opportunite.prospect?.nom ?? "Prospect";

/**
 * Export des offres (FMS lot 5, étape 5.4 ; plan § 8) : la liste affichée,
 * une ligne par offre, ou `niveau=lignes` pour une ligne par ligne d'offre.
 * `offre.gerer`, sous la RLS, journalisé et plafonné.
 */
export const GET = withAuthz("offre.gerer", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresOffres(url.searchParams);
  const format = lireFormat(url.searchParams);
  const aujourdhui = aujourdhuiUtc();
  const enTete: Colonne<Offre>[] = [
    { libelle: "N° offre", valeur: (o) => o.numero },
    { libelle: "Client ou prospect", valeur: titulaire, largeur: 30 },
    { libelle: "N° client", valeur: (o) => o.opportunite.client?.numeroGroupe ?? "" },
    { libelle: "Opportunité", valeur: (o) => o.opportunite.titre, largeur: 30 },
    { libelle: "Entité", valeur: (o) => ENTITES_UI[o.entite.code].libelle },
    { libelle: "Responsable", valeur: (o) => nomCollaborateur(o.responsable), largeur: 24 },
    { libelle: "Date", type: "date", valeur: (o) => o.dateOffre },
    { libelle: "Valable jusqu'au", type: "date", valeur: (o) => o.valableJusqua },
    { libelle: "Statut", valeur: (o) => LIBELLES_STATUT_OFFRE[o.statut] },
    { libelle: "Envoyée le", type: "date", valeur: (o) => o.envoyeeLe },
    { libelle: "Relance le", type: "date", valeur: (o) => o.relanceLe },
    { libelle: "À relancer", valeur: (o) => (offreARelancer(o, aujourdhui) ? "Oui" : "Non") },
    { libelle: "Réponse le", type: "date", valeur: (o) => o.reponduLe },
    {
      libelle: "Motif du refus",
      valeur: (o) => [o.motifRefusRef?.libelle, o.motifRefus].filter(Boolean).join(" — "),
      largeur: 26,
    },
  ];
  if (url.searchParams.get("niveau") === "lignes") {
    const lignes = await transactionPour(contexte, (tx) =>
      chargerLignesOffres(tx, utilisateur.id, filtres, PLAFOND_EXPORT),
    );
    const colonnes: Colonne<Ligne>[] = [
      ...enTete
        .slice(0, 9)
        .map((c) => ({ ...c, valeur: (l: Ligne) => c.valeur(l.offre) }) as Colonne<Ligne>),
      { libelle: "Prestation", valeur: (l) => l.prestation?.libelle ?? "", largeur: 26 },
      { libelle: "Libellé", valeur: (l) => l.libelle, largeur: 30 },
      { libelle: "Quantité", type: "nombre", valeur: (l) => Number(l.quantite) },
      { libelle: "Unité", valeur: (l) => LIBELLES_UNITE[l.unite] },
      { libelle: "Prix unitaire (CHF)", type: "montant", valeur: (l) => Number(l.prixUnitaire) },
      { libelle: "Montant (CHF)", type: "montant", valeur: (l) => Number(l.montant) },
      { libelle: "Remarque", valeur: (l) => l.remarque ?? "", largeur: 26 },
    ];
    return repondreExport({
      contexte,
      ressource: "offre_ligne",
      format,
      base: "lignes-offres",
      feuille: "Lignes d'offres",
      colonnes,
      lignes,
      filtres: { ...parametresOffres(filtres), niveau: "lignes" },
    });
  }
  const offres = await transactionPour(contexte, (tx) =>
    chargerOffres(tx, utilisateur.id, filtres, PLAFOND_EXPORT, aujourdhui),
  );
  const colonnes: Colonne<Offre>[] = [
    ...enTete.slice(0, 9),
    { libelle: "Montant (CHF)", type: "montant", valeur: (o) => Number(o.montantTotal) },
    { libelle: "Lignes", type: "nombre", valeur: (o) => o._count.lignes },
    ...enTete.slice(9),
  ];
  return repondreExport({
    contexte,
    ressource: "offre",
    format,
    base: "offres",
    feuille: "Offres",
    colonnes,
    lignes: offres,
    filtres: parametresOffres(filtres),
  });
});
