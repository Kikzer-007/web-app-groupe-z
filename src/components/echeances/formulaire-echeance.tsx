import type { EntiteCode } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_TYPE_ECHEANCE, TYPES_ECHEANCE } from "@/lib/echeances/regles";

export type Collaborateur = { id: string; prenom: string; nom: string };

/** Création d'une échéance pour une de mes entités, sans JavaScript. */
export function FormulaireEcheance({
  action,
  retour,
  entites,
  collaborateurs,
  responsableParDefaut,
  clientNumero,
}: {
  action: (formData: FormData) => Promise<void>;
  retour: string;
  entites: readonly EntiteCode[];
  collaborateurs: readonly Collaborateur[];
  responsableParDefaut: string;
  clientNumero?: string;
}) {
  return (
    <form
      action={action}
      className="border-border grid gap-3 rounded-lg border p-3 md:grid-cols-2 lg:grid-cols-4"
      aria-label="Nouvelle échéance"
    >
      <input type="hidden" name="retour" value={retour} />
      <div className="space-y-1">
        <Label htmlFor="ech-client">N° groupe du client</Label>
        <Input
          id="ech-client"
          name="clientNumero"
          required
          defaultValue={clientNumero}
          placeholder="ex. Z-000123"
          pattern="(Z-?)?[0-9]{1,6}"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ech-entite">Entité</Label>
        <NativeSelect
          id="ech-entite"
          name="entite"
          className="w-full"
          required
          defaultValue={entites[0]}
        >
          {entites.map((e) => (
            <NativeSelectOption key={e} value={e}>
              {ENTITES_UI[e].libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ech-type">Type d&apos;échéance</Label>
        <NativeSelect id="ech-type" name="type" className="w-full" required defaultValue="">
          <NativeSelectOption value="" disabled>
            Choisir un type
          </NativeSelectOption>
          {TYPES_ECHEANCE.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {LIBELLES_TYPE_ECHEANCE[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ech-date">Date de l&apos;échéance</Label>
        <Input id="ech-date" name="date" type="date" required />
      </div>
      <div className="space-y-1 md:col-span-2">
        <Label htmlFor="ech-libelle">Libellé de l&apos;échéance</Label>
        <Input id="ech-libelle" name="libelle" required minLength={3} maxLength={200} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ech-responsable">Responsable</Label>
        <NativeSelect
          id="ech-responsable"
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
        <Label htmlFor="ech-reference">Référence externe</Label>
        <Input
          id="ech-reference"
          name="referenceExterne"
          maxLength={100}
          placeholder="n° de police, mandat…"
        />
      </div>
      <fieldset className="flex flex-wrap gap-4 text-sm md:col-span-2">
        <legend className="mb-1 text-sm font-medium">Relances automatiques</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="relancesClient" value="1" defaultChecked />
          Client (courriel J-30, J-10, J-3)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="relancesCollaborateur" value="1" defaultChecked />
          Collaborateur (tâche J-7 et jour J)
        </label>
      </fieldset>
      <div className="space-y-1 md:col-span-2 lg:col-span-1">
        <Label htmlFor="ech-notes">Notes</Label>
        <Textarea id="ech-notes" name="notes" rows={1} maxLength={2000} />
      </div>
      <div className="flex items-end">
        <Button type="submit">Créer l&apos;échéance</Button>
      </div>
    </form>
  );
}
