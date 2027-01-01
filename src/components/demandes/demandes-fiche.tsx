import { Plus } from "lucide-react";
import { Fenetre } from "@/components/ui/fenetre";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour } from "@/lib/db";
import { chargerCategories, chargerDemandesDe } from "@/lib/demandes/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { creerDemandeAction } from "@/app/(app)/demandes/actions";
import { ListeDemandes } from "./liste-demandes";
import { ChampsDemande } from "./saisie-demande";

/**
 * Onglet Demandes d'une fiche client ou mandat (FMS lot 5, étape 5.2 ; plan
 * § 6) : les demandes du client (ou du mandat), ouvertes d'abord ; la
 * saisie s'ouvre dans une fenêtre « Nouvelle demande », client connu. `demande.saisir` ; RLS en plus.
 */
export async function DemandesFiche({
  cible,
  clientId,
  retour,
  utilisateur,
}: {
  cible: { clientId: string } | { mandatId: string };
  clientId: string;
  retour: string;
  utilisateur: UtilisateurConnecte;
}) {
  if (!utilisateur.permissions.includes("demande.saisir")) {
    return (
      <p className="text-muted-foreground text-sm">
        Les demandes clients ne vous sont pas ouvertes.
      </p>
    );
  }
  const [demandes, categories] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([chargerDemandesDe(tx, cible), chargerCategories(tx, utilisateur, true)]),
  );
  return (
    <section aria-labelledby="titre-demandes" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="titre-demandes" className="text-lg font-semibold">
            Demandes
          </h2>
          <p className="text-muted-foreground text-xs">
            Ce que le client nous a demandé, jusqu&apos;à la réponse. Les ouvertes d&apos;abord.
          </p>
        </div>
        {categories.length > 0 ? (
          <Fenetre
            declencheur={{
              libelle: "Nouvelle demande",
              icone: <Plus aria-hidden="true" />,
              variante: "default",
            }}
            titre="Nouvelle demande"
            description="Reçue aujourd'hui, échéance selon la catégorie, vous comme responsable."
            action={creerDemandeAction}
            cache={
              <>
                <input type="hidden" name="retour" value={retour} />
                <input type="hidden" name="clientId" value={clientId} />
              </>
            }
            libelleValider="Enregistrer la demande"
            libelleEnCours="Enregistrement…"
          >
            <ChampsDemande categories={categories} />
          </Fenetre>
        ) : (
          <p className="text-muted-foreground max-w-xs text-xs">
            Aucune catégorie de demande n&apos;est ouverte à vos entités : la saisie se fait par une
            entité qui en a.
          </p>
        )}
      </div>
      {demandes.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Aucune demande enregistrée.
          {categories.length > 0 ? " « Nouvelle demande » en enregistre une." : ""}
        </p>
      ) : (
        <ListeDemandes
          demandes={demandes}
          aujourdhui={aujourdhuiUtc()}
          libelle="Demandes du client"
          sansClient
        />
      )}
    </section>
  );
}
