import type { TypeEvenement } from "@/generated/prisma/enums";
import { FenetreEvenement } from "@/components/clients/fenetre-evenement";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  LIBELLES_SOURCE_EVENEMENT,
  LIBELLES_TYPE_EVENEMENT,
  SOURCE_ATTENDUE_PAR_TYPE,
} from "@/lib/regles/evenements";
import { CHAMPS_SAISIE, type ChampSaisie } from "@/lib/regles/saisie";

/**
 * « Signaler un événement » sur la fiche (refonte UX) : un bouton ouvre une
 * fenêtre guidée, le type d'abord, puis les champs de ce type (rendus ici,
 * côté serveur, pour chaque type saisissable) envoyés à la Server Action.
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
  const champs = Object.fromEntries(
    types.map((t) => {
      const source = SOURCE_ATTENDUE_PAR_TYPE[t];
      return [
        t,
        <div key={t} className="space-y-4">
          <p className="text-sm">
            <span className="font-medium">{LIBELLES_TYPE_EVENEMENT[t]}</span>
            {source && source !== "webapp" ? (
              <span className="text-muted-foreground">
                {" "}
                — sera automatisé par la synchronisation {LIBELLES_SOURCE_EVENEMENT[source]} ; en
                attendant, la saisie manuelle déclenche les mêmes règles.
              </span>
            ) : null}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {CHAMPS_SAISIE[t].map((champ) => (
              <Champ key={champ.nom} champ={champ} />
            ))}
          </div>
        </div>,
      ];
    }),
  );
  return (
    <FenetreEvenement
      action={action}
      clientId={clientId}
      options={types.map((t) => ({ valeur: t, libelle: LIBELLES_TYPE_EVENEMENT[t] }))}
      champs={champs}
      typeInitial={type}
    />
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
