import type { UtilisateurConnecte } from "@/lib/auth/session";
import { transactionPour } from "@/lib/db";
import { chargerCategories, chargerDemandesDe } from "@/lib/demandes/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { creerDemandeAction } from "@/app/(app)/demandes/actions";
import { ListeDemandes } from "./liste-demandes";
import { SaisieDemande } from "./saisie-demande";

/**
 * Onglet Demandes d'une fiche client ou mandat (FMS lot 5, étape 5.2 ; plan
 * § 6) : les demandes du client (ou du mandat), ouvertes d'abord, et la
 * saisie en une ligne, client connu. `demande.saisir` ; RLS en plus.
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
      <h2 id="titre-demandes" className="text-lg font-semibold">
        Demandes
      </h2>
      <p className="text-muted-foreground text-xs">
        Ce que le client nous a demandé, jusqu&apos;à la réponse. Les ouvertes d&apos;abord.
      </p>
      {categories.length > 0 ? (
        <div className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
          <SaisieDemande
            action={creerDemandeAction}
            retour={retour}
            categories={categories}
            clientId={clientId}
          />
        </div>
      ) : null}
      {demandes.length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucune demande.</p>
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
