import type { EntiteCode } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { optionsServices } from "@/lib/opportunites/regles";

export type Collaborateur = { id: string; prenom: string; nom: string };

/**
 * Création d'une opportunité : pour une de mes entités (origine manuelle) ou
 * pour une autre entité du groupe (recommandation interne : le responsable est
 * alors choisi par l'application, comme pour une règle). Sans JavaScript.
 */
export function FormulaireOpportunite({
  action,
  retour,
  entites,
  collaborateurs,
  responsableParDefaut,
}: {
  action: (formData: FormData) => Promise<void>;
  retour: string;
  entites: readonly EntiteCode[];
  collaborateurs: readonly Collaborateur[];
  responsableParDefaut: string;
}) {
  const options = optionsServices();
  const groupes = (["courtage", "fiduciaire", "informatique"] as const).map((entite) => ({
    entite,
    mienne: entites.includes(entite),
    options: options.filter((o) => o.entite === entite),
  }));
  return (
    <form
      action={action}
      className="border-border grid gap-3 rounded-lg border p-3 md:grid-cols-2 lg:grid-cols-4"
      aria-label="Nouvelle opportunité"
    >
      <input type="hidden" name="retour" value={retour} />
      <div className="space-y-1">
        <Label htmlFor="opp-client">N° groupe du client</Label>
        <Input
          id="opp-client"
          name="clientNumero"
          required
          placeholder="ex. Z-000123"
          pattern="(Z-?)?[0-9]{1,6}"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="opp-service">Service proposé</Label>
        <NativeSelect id="opp-service" name="service" className="w-full" required defaultValue="">
          <NativeSelectOption value="" disabled>
            Choisir un service
          </NativeSelectOption>
          {groupes.map((g) => (
            <NativeSelectOptGroup
              key={g.entite}
              label={`${ENTITES_UI[g.entite].libelle}${g.mienne ? "" : " (recommandation)"}`}
            >
              {g.options.map((o) => (
                <NativeSelectOption key={o.valeur} value={o.valeur}>
                  {o.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1 md:col-span-2">
        <Label htmlFor="opp-titre">Titre de l&apos;opportunité</Label>
        <Input id="opp-titre" name="titre" required minLength={3} maxLength={200} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="opp-montant">Montant estimé (CHF)</Label>
        <Input id="opp-montant" name="montantEstime" type="number" min={0} step="0.01" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="opp-echeance">Suivi prévu le</Label>
        <Input id="opp-echeance" name="echeanceSuivi" type="date" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="opp-responsable">Responsable (mes entités)</Label>
        <NativeSelect
          id="opp-responsable"
          name="responsableId"
          className="w-full"
          defaultValue={responsableParDefaut}
        >
          {collaborateurs.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.prenom} {c.nom}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1 md:col-span-2 lg:col-span-3">
        <Label htmlFor="opp-description">Description</Label>
        <Textarea id="opp-description" name="description" rows={2} maxLength={2000} />
      </div>
      <div className="flex items-end">
        <Button type="submit">Créer l&apos;opportunité</Button>
      </div>
      <p className="text-muted-foreground text-xs md:col-span-2 lg:col-span-4">
        Un service d&apos;une autre entité devient une recommandation : son responsable est le
        conseiller de cette entité pour le client, et vous n&apos;en verrez que le statut.
      </p>
    </form>
  );
}
