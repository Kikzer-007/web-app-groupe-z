import { Plus } from "lucide-react";
import { creerMandat } from "@/app/(app)/mandats/nouveau/actions";
import { ChoixClient } from "@/components/mandats/choix-client";
import { RecapitulatifMandat } from "@/components/mandats/recapitulatif-mandat";
import type { Declencheur } from "@/components/ui/fenetre";
import { FenetreGuidee, type EtapeGuidee } from "@/components/ui/fenetre-guidee";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type ClientPossible = { id: string; nom: string; numeroGroupe: string };
type Personne = { id: string; prenom: string; nom: string };

/**
 * Création d'un mandat fiduciaire (refonte UX, MAN-57) : une fenêtre guidée,
 * une question à la fois (client, responsable, prestations, récapitulatif).
 * Avec un client déjà connu (depuis sa fiche), l'étape « Client » disparaît.
 */
export function NouveauMandat({
  clients,
  client,
  collaborateurs,
  prestations,
  utilisateurId,
  ouvrirAuChargement,
  declencheur = {
    libelle: "Nouveau mandat",
    icone: <Plus aria-hidden="true" />,
    variante: "default",
  },
}: {
  /** Clients proposés (sans mandat fiduciaire en cours) ; ignoré si `client` est donné. */
  clients?: readonly ClientPossible[];
  client?: ClientPossible;
  collaborateurs: readonly Personne[];
  prestations: readonly { id: string; libelle: string }[];
  utilisateurId: string;
  ouvrirAuChargement?: boolean;
  declencheur?: Declencheur;
}) {
  const etapes: EtapeGuidee[] = [];
  if (!client) {
    etapes.push({
      titre: "Client",
      explication: "Pour quel client ouvrez-vous ce mandat ?",
      contenu: <ChoixClient clients={clients ?? []} />,
    });
  }
  etapes.push(
    {
      titre: "Responsable",
      explication: "Qui pilote le mandat ? Il pourra composer l'équipe ensuite.",
      contenu: (
        <div className="space-y-1.5">
          <Label htmlFor="nouveau-mandat-responsable">Responsable du mandat</Label>
          <NativeSelect
            id="nouveau-mandat-responsable"
            name="responsableId"
            className="w-full"
            defaultValue={collaborateurs.some((c) => c.id === utilisateurId) ? utilisateurId : ""}
            required
          >
            <NativeSelectOption value="" disabled>
              Choisir…
            </NativeSelectOption>
            {collaborateurs.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.nom} {c.prenom}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ),
    },
    {
      titre: "Prestations",
      explication:
        "Ce que nous faisons pour ce client. Qui réalise quoi et à quelle fréquence se règle ensuite dans l'onglet Prestations.",
      contenu: (
        <>
          <fieldset className="space-y-2">
            <legend className="sr-only">Prestations (réalisées par nous)</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {prestations.map((p) => (
                <div key={p.id} className="flex items-center gap-2">
                  <input
                    id={`nouveau-mandat-prestation-${p.id}`}
                    name="prestationIds"
                    value={p.id}
                    type="checkbox"
                    className="border-input size-4 rounded"
                  />
                  <Label htmlFor={`nouveau-mandat-prestation-${p.id}`} className="font-normal">
                    {p.libelle}
                  </Label>
                </div>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="nouveau-mandat-remarques">Remarques (facultatif)</Label>
            <Textarea id="nouveau-mandat-remarques" name="remarques" maxLength={2000} rows={3} />
          </div>
        </>
      ),
    },
    {
      titre: "Récapitulatif",
      explication: "Vérifiez avant de créer le mandat.",
      contenu: (
        <RecapitulatifMandat
          client={client ? `${client.nom} (${client.numeroGroupe})` : undefined}
        />
      ),
    },
  );

  return (
    <FenetreGuidee
      declencheur={declencheur}
      titre="Nouveau mandat"
      etapes={etapes}
      action={creerMandat}
      cache={client ? <input type="hidden" name="clientId" value={client.id} /> : undefined}
      libelleValider="Créer le mandat"
      libelleEnCours="Création…"
      couleur="var(--module-mandats)"
      ouvrirAuChargement={ouvrirAuChargement}
    />
  );
}
