import Link from "next/link";
import type { TypeEvenement } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  LIBELLES_SOURCE_EVENEMENT,
  LIBELLES_TYPE_EVENEMENT,
  SOURCE_ATTENDUE_PAR_TYPE,
} from "@/lib/regles/evenements";
import { CHAMPS_SAISIE, type ChampSaisie } from "@/lib/regles/saisie";

/**
 * « Signaler un événement » sur la fiche, sans JavaScript : le type se choisit
 * par un formulaire GET (paramètre `type`), puis les champs de ce type sont
 * rendus côté serveur et envoyés à la Server Action.
 */
export function FormulaireEvenement({
  action,
  clientId,
  types,
  type,
}: {
  action: (formData: FormData) => Promise<void>;
  clientId: string;
  types: readonly TypeEvenement[];
  type: TypeEvenement | undefined;
}) {
  if (types.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Aucun type d&apos;événement n&apos;est signalé par vos entités.
      </p>
    );
  }
  const source = type ? SOURCE_ATTENDUE_PAR_TYPE[type] : null;
  return (
    <div className="border-border space-y-4 rounded-lg border p-3">
      <form
        method="get"
        action={`/clients/${clientId}`}
        className="flex flex-wrap items-end gap-3"
        aria-label="Choix du type d'événement"
      >
        <input type="hidden" name="onglet" value="evenements" />
        <div className="space-y-1">
          <Label htmlFor="evenement-type">Type d&apos;événement</Label>
          <NativeSelect id="evenement-type" name="type" defaultValue={type ?? ""}>
            <NativeSelectOption value="">Choisir…</NativeSelectOption>
            {types.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {LIBELLES_TYPE_EVENEMENT[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Choisir
        </Button>
      </form>
      {type ? (
        <form
          action={action}
          className="grid gap-3 md:grid-cols-2"
          aria-label="Signaler un événement"
        >
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="type" value={type} />
          <p className="text-sm md:col-span-2">
            <span className="font-medium">{LIBELLES_TYPE_EVENEMENT[type]}</span>
            {source && source !== "webapp" ? (
              <span className="text-muted-foreground">
                {" "}
                — sera automatisé par la synchronisation {LIBELLES_SOURCE_EVENEMENT[source]} ; en
                attendant, la saisie manuelle déclenche les mêmes règles.
              </span>
            ) : null}
          </p>
          {CHAMPS_SAISIE[type].map((champ) => (
            <Champ key={champ.nom} champ={champ} />
          ))}
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <Button type="submit">Signaler l&apos;événement</Button>
            <Link
              href={`/clients/${clientId}?onglet=evenements`}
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

function Champ({ champ }: { champ: ChampSaisie }) {
  const id = `evenement-${champ.nom}`;
  const aideId = champ.aide ? `${id}-aide` : undefined;
  const commun = {
    id,
    name: champ.nom,
    required: champ.requis,
    "aria-describedby": aideId,
  };
  return (
    <div className={`space-y-1 ${champ.type === "texte_long" ? "md:col-span-2" : ""}`}>
      <Label htmlFor={id}>{champ.libelle}</Label>
      {champ.type === "texte_long" ? (
        <Textarea {...commun} rows={3} maxLength={1000} />
      ) : champ.type === "date" ? (
        <Input {...commun} type="date" />
      ) : champ.type === "nombre" ? (
        <Input {...commun} type="number" inputMode="numeric" step="1" min={0} />
      ) : champ.type === "montant" ? (
        <Input {...commun} type="number" inputMode="decimal" step="0.01" min={0} />
      ) : champ.type === "url" ? (
        <Input {...commun} type="url" maxLength={500} />
      ) : (
        <Input {...commun} type="text" maxLength={200} />
      )}
      {champ.aide ? (
        <p id={aideId} className="text-muted-foreground text-xs">
          {champ.aide}
        </p>
      ) : null}
    </div>
  );
}
