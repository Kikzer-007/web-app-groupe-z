import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LIBELLES_CATEGORIE_DOCUMENT } from "@/lib/clients/referentiels";
import { CATEGORIES_DOCUMENT } from "@/lib/documents/regles";
import type { RubriqueChargee } from "@/lib/dossier/service";

/** Création ou modification d'une rubrique du dossier permanent (sans JavaScript). */
export function FormulaireRubrique({
  action,
  rubrique,
  ordreParDefaut = 0,
}: {
  action: (formData: FormData) => Promise<void>;
  rubrique?: RubriqueChargee;
  ordreParDefaut?: number;
}) {
  const p = rubrique ? `rubrique-${rubrique.id}` : "rubrique-nouvelle";
  return (
    <form
      action={action}
      className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
      aria-label={rubrique ? `Modifier : ${rubrique.libelle}` : "Ajouter une rubrique"}
    >
      {rubrique ? <input type="hidden" name="id" value={rubrique.id} /> : null}
      <div className="space-y-1 lg:col-span-2">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          required
          minLength={3}
          maxLength={120}
          defaultValue={rubrique?.libelle ?? ""}
        />
      </div>
      <div className="space-y-1 lg:col-span-2">
        <Label htmlFor={`${p}-description`}>Précision (facultatif)</Label>
        <Input
          id={`${p}-description`}
          name="description"
          maxLength={300}
          defaultValue={rubrique?.description ?? ""}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${p}-categorie`}>Catégorie du document</Label>
        <NativeSelect
          id={`${p}-categorie`}
          name="categorieDocument"
          className="w-full"
          required
          defaultValue={rubrique?.categorieDocument ?? "contrat"}
        >
          {CATEGORIES_DOCUMENT.map((c) => (
            <NativeSelectOption key={c} value={c}>
              {LIBELLES_CATEGORIE_DOCUMENT[c]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${p}-ordre`}>Ordre</Label>
        <Input
          id={`${p}-ordre`}
          name="ordre"
          type="number"
          min={0}
          max={9999}
          step={1}
          required
          defaultValue={rubrique?.ordre ?? ordreParDefaut}
        />
      </div>
      <div className="flex items-center gap-2 lg:col-span-2">
        <input
          id={`${p}-active`}
          name="active"
          type="checkbox"
          defaultChecked={rubrique?.active ?? true}
          className="size-4"
        />
        <Label htmlFor={`${p}-active`}>Active (affichée sur les fiches)</Label>
      </div>
      <div className="flex items-end">
        <Button type="submit" size="sm">
          {rubrique ? "Enregistrer" : "Ajouter"}
        </Button>
      </div>
    </form>
  );
}
