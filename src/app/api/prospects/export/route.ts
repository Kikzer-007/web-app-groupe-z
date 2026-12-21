import { withAuthz } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { nomCollaborateur } from "@/lib/format";
import {
  LIBELLES_STATUT_PROSPECT,
  lireFiltresProspects,
  parametresProspects,
  prospectEnRetard,
} from "@/lib/prospects/regles";
import { chargerProspects } from "@/lib/prospects/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";

type Ligne = Awaited<ReturnType<typeof chargerProspects>>[number];

/**
 * Export des prospects (FMS lot 5, étape 5.3 ; plan § 8) : la liste affichée,
 * sous la RLS. `prospect.gerer`, journalisé, plafonné.
 */
export const GET = withAuthz("prospect.gerer", async (request, { contexte, utilisateur }) => {
  const url = new URL(request.url);
  const filtres = lireFiltresProspects(url.searchParams);
  const aujourdhui = aujourdhuiUtc();
  const lignes = await transactionPour(contexte, (tx) =>
    chargerProspects(tx, utilisateur.id, filtres, PLAFOND_EXPORT),
  );
  const colonnes: Colonne<Ligne>[] = [
    { libelle: "Prospect", valeur: (l) => l.nom, largeur: 30 },
    { libelle: "Type", valeur: (l) => (l.type === "societe" ? "Société" : "Personne") },
    { libelle: "Contact", valeur: (l) => l.contact ?? "", largeur: 24 },
    { libelle: "E-mail", valeur: (l) => l.email ?? "", largeur: 28 },
    { libelle: "Téléphone", valeur: (l) => l.telephone ?? "" },
    { libelle: "Localité", valeur: (l) => l.localite ?? "" },
    { libelle: "Entité", valeur: (l) => ENTITES_UI[l.entite.code].libelle },
    { libelle: "Origine", valeur: (l) => l.origine?.libelle ?? "", largeur: 22 },
    { libelle: "Recommandé par", valeur: (l) => l.recommandePar ?? "", largeur: 24 },
    { libelle: "Responsable", valeur: (l) => nomCollaborateur(l.responsable), largeur: 24 },
    { libelle: "Créé le", type: "date", valeur: (l) => l.createdAt },
    { libelle: "Prochaine action", valeur: (l) => l.prochaineAction ?? "", largeur: 30 },
    { libelle: "Pour le", type: "date", valeur: (l) => l.prochaineActionLe },
    { libelle: "En retard", valeur: (l) => (prospectEnRetard(l, aujourdhui) ? "Oui" : "Non") },
    { libelle: "Opportunités", type: "nombre", valeur: (l) => l._count.opportunites },
    { libelle: "Statut", valeur: (l) => LIBELLES_STATUT_PROSPECT[l.statut] },
    { libelle: "N° client", valeur: (l) => l.client?.numeroGroupe ?? "" },
  ];
  return repondreExport({
    contexte,
    ressource: "prospect",
    format: lireFormat(url.searchParams),
    base: "prospects",
    feuille: "Prospects",
    colonnes,
    lignes,
    filtres: parametresProspects(filtres),
  });
});
