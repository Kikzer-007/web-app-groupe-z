import type { TypeElementValidation } from "@/generated/prisma/enums";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ChampSaisie } from "@/lib/regles/saisie";
import { CHAMPS_ELEMENT, OPTIONS_CHAMP } from "@/lib/validation/regles";

/**
 * Champs d'un élément de validation, générés depuis `CHAMPS_ELEMENT` (noms
 * préfixés `donnees.`), préremplis avec les données proposées. Sans JavaScript.
 */
export function ChampsElement({
  type,
  valeurs,
  prefixe,
}: {
  type: TypeElementValidation;
  valeurs: Record<string, unknown> | null;
  prefixe: string;
}) {
  return (
    <>
      {CHAMPS_ELEMENT[type].map((champ) => (
        <Champ
          key={champ.nom}
          champ={champ}
          prefixe={prefixe}
          valeur={valeurs?.[champ.nom] ?? null}
        />
      ))}
    </>
  );
}

function Champ({
  champ,
  prefixe,
  valeur,
}: {
  champ: ChampSaisie;
  prefixe: string;
  valeur: unknown;
}) {
  const id = `${prefixe}-${champ.nom}`;
  const aideId = champ.aide ? `${id}-aide` : undefined;
  const texte = valeur === null || valeur === undefined ? "" : String(valeur);
  const commun = {
    id,
    name: `donnees.${champ.nom}`,
    required: champ.requis,
    "aria-describedby": aideId,
  };
  const options = OPTIONS_CHAMP[champ.nom] ?? [];
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{champ.libelle}</Label>
      {champ.type === "liste" ? (
        <NativeSelect {...commun} defaultValue={texte} className="w-full">
          {options.map((o) => (
            <NativeSelectOption key={o.valeur} value={o.valeur}>
              {o.libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : champ.type === "date" ? (
        <Input {...commun} type="date" defaultValue={texte} />
      ) : champ.type === "nombre" ? (
        <Input
          {...commun}
          type="number"
          inputMode="numeric"
          step="1"
          min={0}
          defaultValue={texte}
        />
      ) : champ.type === "montant" ? (
        <Input
          {...commun}
          type="number"
          inputMode="decimal"
          step="0.01"
          min={0}
          defaultValue={texte}
        />
      ) : (
        <Input {...commun} type="text" maxLength={200} defaultValue={texte} />
      )}
      {champ.aide ? (
        <p id={aideId} className="text-muted-foreground text-xs">
          {champ.aide}
        </p>
      ) : null}
    </div>
  );
}
