import { lignesRevueAcces } from "@/lib/administration/acces";
import { chargerRevue } from "@/lib/administration/revue";
import { withAuthz } from "@/lib/authz";
import { lireFormat, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { formaterDate } from "@/lib/format";

/**
 * Export de la revue des accès « qui a accès à quoi » (FMS lot 0, étape 0.5,
 * écran 6 ; Excel depuis le lot 2, étape 2.0). Permission `utilisateur.gerer` ;
 * l'export est journalisé.
 */
export const GET = withAuthz(
  "utilisateur.gerer",
  async (request, { db, contexte, utilisateur }) => {
    const revue = await chargerRevue(db, utilisateur);
    const [entete = [], ...lignes] = lignesRevueAcces(revue, formaterDate);
    const colonnes: Colonne<string[]>[] = entete.map((libelle, i) => ({
      libelle,
      valeur: (l) => l[i] ?? "",
      largeur: 24,
    }));
    return repondreExport({
      contexte,
      ressource: "revue_acces",
      format: lireFormat(new URL(request.url).searchParams),
      base: "revue-acces",
      feuille: "Revue des accès",
      colonnes,
      lignes,
    });
  },
);
