import type { EntiteCode } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_PRIORITE, PRIORITES } from "@/lib/taches/regles";

export type Collaborateur = { id: string; prenom: string; nom: string };

/**
 * Création rapide d'une tâche. Depuis une fiche, `clientId` est fixé ; depuis
 * « Mes tâches », le client se saisit par numéro groupe (facultatif).
 * L'entité ne peut être qu'une des entités de l'utilisateur (vide : groupe).
 */
export function FormulaireTache({
  action,
  retour,
  clientId,
  entites,
  collaborateurs,
  responsableParDefaut,
  prefixe = "tache",
}: {
  action: (formData: FormData) => Promise<void>;
  retour: string;
  clientId?: string;
  entites: readonly EntiteCode[];
  collaborateurs: readonly Collaborateur[];
  responsableParDefaut: string;
  prefixe?: string;
}) {
  const id = (champ: string) => `${prefixe}-${champ}`;
  return (
    <form
      action={action}
      className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"
      aria-label="Nouvelle tâche"
    >
      <input type="hidden" name="retour" value={retour} />
      {clientId ? <input type="hidden" name="clientId" value={clientId} /> : null}
      <div className="space-y-1 md:col-span-2">
        <Label htmlFor={id("titre")}>Titre de la tâche</Label>
        <Input id={id("titre")} name="titre" required maxLength={200} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("echeance")}>Échéance</Label>
        <Input id={id("echeance")} name="echeance" type="date" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("priorite")}>Priorité</Label>
        <NativeSelect id={id("priorite")} name="priorite" className="w-full" defaultValue="normale">
          {PRIORITES.map((p) => (
            <NativeSelectOption key={p} value={p}>
              {LIBELLES_PRIORITE[p]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("responsable")}>Responsable</Label>
        <NativeSelect
          id={id("responsable")}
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
      <div className="space-y-1">
        <Label htmlFor={id("entite")}>Entité</Label>
        <NativeSelect id={id("entite")} name="entite" className="w-full" defaultValue="">
          <NativeSelectOption value="">Groupe (toutes les entités)</NativeSelectOption>
          {entites.map((e) => (
            <NativeSelectOption key={e} value={e}>
              {ENTITES_UI[e].libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("duree")}>Durée prévue (heures)</Label>
        <Input
          id={id("duree")}
          name="dureePrevue"
          inputMode="decimal"
          placeholder="facultatif, ex. 1,5"
        />
      </div>
      {clientId ? null : (
        <div className="space-y-1">
          <Label htmlFor={id("client")}>N° groupe du client</Label>
          <Input
            id={id("client")}
            name="clientNumero"
            placeholder="facultatif, ex. Z-000123"
            pattern="(Z-?)?[0-9]{1,6}"
          />
        </div>
      )}
      <div className={`space-y-1 ${clientId ? "md:col-span-2" : "md:col-span-2 lg:col-span-3"}`}>
        <Label htmlFor={id("description")}>Description</Label>
        <Textarea id={id("description")} name="description" rows={2} maxLength={5000} />
      </div>
      <div className="flex items-end">
        <Button type="submit">Créer la tâche</Button>
      </div>
    </form>
  );
}
