import { withAuthz } from "@/lib/authz";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { LIBELLES_STATUT_TEMPS, lireFiltresTemps } from "@/lib/temps/regles";
import { lire } from "@/lib/temps/service";
import { chargerTempsExport } from "@/lib/temps/validation";

type Ligne = Awaited<ReturnType<typeof chargerTempsExport>>[number];

const nom = (p: { prenom: string; nom: string } | null | undefined) =>
  p ? `${p.prenom} ${p.nom}` : "";

/**
 * Export des temps saisis (FMS lot 2, étape 2.6) : filtres du, au, personne,
 * statut. Permission `temps.exporter` (direction), journalisé ; la RLS borne
 * les lignes aux entités du périmètre. En heures, pas en francs (lot 3).
 */
export const GET = withAuthz("temps.exporter", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresTemps(url.searchParams);
  const lignes = await lire(utilisateur, (tx) => chargerTempsExport(tx, filtres, PLAFOND_EXPORT));
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Date", type: "date", valeur: (l) => l.date },
    { libelle: "Collaborateur", valeur: (l) => nom(l.utilisateur), largeur: 22 },
    { libelle: "Entité", valeur: (l) => ENTITES_UI[l.entite.code].libelle },
    { libelle: "N° client", valeur: (l) => l.client?.numeroGroupe ?? "" },
    {
      libelle: "Client",
      valeur: (l) => l.client?.nom ?? (l.clientEfface ? "Client effacé" : ""),
      largeur: 28,
    },
    { libelle: "N° mandat", valeur: (l) => l.mandat?.numero ?? "" },
    { libelle: "Prestation", valeur: (l) => l.prestation?.libelle ?? "", largeur: 22 },
    { libelle: "Tâche", valeur: (l) => l.tache?.titre ?? "", largeur: 28 },
    { libelle: "Activité interne", valeur: (l) => l.activite?.libelle ?? "", largeur: 22 },
    { libelle: "Heures", type: "nombre", valeur: (l) => l.minutes / 60 },
    { libelle: "Facturable", valeur: (l) => (l.facturable ? "Oui" : "Non") },
    { libelle: "Statut", valeur: (l) => LIBELLES_STATUT_TEMPS[l.statut] },
    { libelle: "Validé ou refusé par", valeur: (l) => nom(l.validePar), largeur: 22 },
    { libelle: "Le", type: "dateHeure", valeur: (l) => l.valideLe },
    { libelle: "Motif du refus", valeur: (l) => l.motifRefus ?? "", largeur: 30 },
    { libelle: "Commentaire", valeur: (l) => l.commentaire ?? "", largeur: 40 },
  ];
  return repondreExport({
    contexte,
    ressource: "temps",
    format: lireFormat(url.searchParams),
    base: filtres.du ? `temps-${filtres.du.slice(0, 7)}` : "temps",
    feuille: "Temps",
    colonnes,
    lignes,
    filtres,
  });
});
