import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LIBELLES_PRIORITE, PRIORITES } from "@/lib/taches/regles";
import { afficherParametre, champsParametres } from "@/lib/regles/saisie";
import type { CodeRegle } from "@/lib/regles/parametres";

/** Seuils et options d'une règle : formulaire généré depuis son schéma de paramètres. */
export function FormulaireParametres({
  action,
  code,
  parametres,
  modifiable,
}: {
  action: (formData: FormData) => Promise<void>;
  code: CodeRegle;
  parametres: Record<string, unknown>;
  modifiable: boolean;
}) {
  const champs = champsParametres(code);
  return (
    <form
      action={action}
      className="border-border grid gap-3 rounded-lg border p-3 md:grid-cols-2"
      aria-label="Paramètres de la règle"
    >
      <input type="hidden" name="code" value={code} />
      {champs.map((champ) => {
        const id = `parametre-${champ.nom}`;
        const valeur = parametres[champ.nom];
        if (champ.type === "booleen") {
          return (
            <div key={champ.nom} className="flex items-center gap-2 md:col-span-2">
              <input
                id={id}
                name={champ.nom}
                type="checkbox"
                defaultChecked={valeur === true}
                disabled={!modifiable}
                className="size-4"
              />
              <Label htmlFor={id}>{champ.libelle}</Label>
            </div>
          );
        }
        return (
          <div key={champ.nom} className="space-y-1">
            <Label htmlFor={id}>
              {champ.libelle}
              {champ.unite ? ` (${champ.unite})` : ""}
            </Label>
            {champ.type === "priorite" ? (
              <NativeSelect
                id={id}
                name={champ.nom}
                className="w-full"
                defaultValue={typeof valeur === "string" ? valeur : "normale"}
                disabled={!modifiable}
              >
                {PRIORITES.map((p) => (
                  <NativeSelectOption key={p} value={p}>
                    {LIBELLES_PRIORITE[p]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : champ.type === "nombre" ? (
              <Input
                id={id}
                name={champ.nom}
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                defaultValue={afficherParametre(valeur)}
                disabled={!modifiable}
                required
              />
            ) : (
              <Input
                id={id}
                name={champ.nom}
                type="text"
                defaultValue={afficherParametre(valeur)}
                disabled={!modifiable}
                required
                aria-describedby={champ.type === "liste" ? `${id}-aide` : undefined}
              />
            )}
            {champ.type === "liste" ? (
              <p id={`${id}-aide`} className="text-muted-foreground text-xs">
                Valeurs séparées par des virgules.
              </p>
            ) : null}
          </div>
        );
      })}
      {modifiable ? (
        <div className="md:col-span-2">
          <Button type="submit">Enregistrer les paramètres</Button>
        </div>
      ) : null}
    </form>
  );
}
