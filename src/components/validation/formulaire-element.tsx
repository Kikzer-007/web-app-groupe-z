import Link from "next/link";
import type { TypeElementValidation } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LIBELLES_TYPE_ELEMENT, TYPES_SAISIE_MANUELLE } from "@/lib/validation/regles";
import { ChampsElement } from "./champs-element";

/**
 * Saisie manuelle d'un élément (pièce comptable, valeur de salaire) : le type
 * se choisit par un formulaire GET (`nouveau`), puis les champs du type sont
 * rendus côté serveur et envoyés à la Server Action.
 */
export function FormulaireElement({
  action,
  type,
  retour,
  types = TYPES_SAISIE_MANUELLE,
}: {
  action: (formData: FormData) => Promise<void>;
  type: TypeElementValidation | undefined;
  retour: string;
  types?: readonly TypeElementValidation[];
}) {
  return (
    <div className="space-y-4">
      <form
        method="get"
        action="/validation"
        className="flex flex-wrap items-end gap-3"
        aria-label="Choix du type d'élément"
      >
        <div className="space-y-1">
          <Label htmlFor="nouveau-type">Type d&apos;élément</Label>
          <NativeSelect id="nouveau-type" name="nouveau" defaultValue={type ?? ""}>
            <NativeSelectOption value="">Choisir…</NativeSelectOption>
            {types.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {LIBELLES_TYPE_ELEMENT[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Choisir
        </Button>
      </form>
      {type ? (
        <form action={action} className="grid gap-3 md:grid-cols-2" aria-label="Nouvel élément">
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="retour" value={retour} />
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="nouveau-client">N° groupe du client</Label>
            <Input
              id="nouveau-client"
              name="clientNumero"
              required
              placeholder="Z-000123"
              maxLength={12}
              className="max-w-xs"
            />
          </div>
          <ChampsElement type={type} valeurs={null} prefixe="nouveau" />
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <Button type="submit">Ajouter à la file</Button>
            <Link
              href="/validation"
              className="text-muted-foreground self-center text-sm underline"
            >
              Annuler
            </Link>
          </div>
        </form>
      ) : null}
    </div>
  );
}
