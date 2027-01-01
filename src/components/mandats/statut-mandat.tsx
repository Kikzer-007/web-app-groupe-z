import { CirclePause, CirclePlay, CircleStop, FileX, Undo2 } from "lucide-react";
import { changerStatut } from "@/app/(app)/mandats/[id]/actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmation } from "@/components/ui/confirmation";
import type { Declencheur } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StatutMandat } from "@/generated/prisma/enums";
import { formaterDate } from "@/lib/format";
import { LIBELLES_ACTION_STATUT, motifRequis } from "@/lib/mandats/regles";
import type { FicheMandat } from "@/lib/mandats/service";

const jour = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

/** Ce que chaque changement de statut demande et entraîne, dit avant de confirmer. */
const TEXTES: Readonly<
  Record<StatutMandat, { titre: string; message: string; question?: string; confirmer: string }>
> = {
  en_preparation: {
    titre: "Remettre le mandat en préparation ?",
    message: "Le mandat redevient un brouillon : il n'est plus compté parmi les mandats en cours.",
    confirmer: "Remettre en préparation",
  },
  actif: {
    titre: "Activer le mandat ?",
    message:
      "Le mandat passe en cours à partir de la date de début. Il pourra ensuite être suspendu, résilié ou terminé.",
    confirmer: "Activer le mandat",
  },
  suspendu: {
    titre: "Suspendre le mandat ?",
    message:
      "Le mandat reste ouvert mais aucun processus ne peut y être lancé tant qu'il est suspendu. Vous pourrez le réactiver.",
    question: "Pourquoi suspendre ce mandat ?",
    confirmer: "Suspendre le mandat",
  },
  en_resiliation: {
    titre: "Mettre le mandat en résiliation ?",
    message:
      "Le mandat est signalé comme en résiliation jusqu'à sa fin. Vous pourrez encore le réactiver.",
    question: "Pourquoi résilier ce mandat ?",
    confirmer: "Mettre en résiliation",
  },
  termine: {
    titre: "Terminer le mandat ?",
    message:
      "C'est définitif : un mandat terminé ne peut plus être modifié ni réactivé. Un nouveau mandat pourra être créé pour ce client.",
    question: "Pourquoi terminer ce mandat ?",
    confirmer: "Terminer définitivement",
  },
};

const ICONES: Readonly<Record<StatutMandat, React.ReactNode>> = {
  en_preparation: <Undo2 aria-hidden="true" />,
  actif: <CirclePlay aria-hidden="true" />,
  suspendu: <CirclePause aria-hidden="true" />,
  en_resiliation: <FileX aria-hidden="true" />,
  termine: <CircleStop aria-hidden="true" />,
};

/**
 * Changement de statut (refonte UX, MAN-27 à 30) : chaque transition ouvre une
 * confirmation qui dit la conséquence et demande le motif (et la date) au
 * moment voulu. « Terminer » annonce qu'il est irréversible.
 */
export function ChangerStatut({
  mandat,
  statut,
  declencheur,
}: {
  mandat: FicheMandat;
  statut: StatutMandat;
  declencheur?: Declencheur;
}) {
  const t = TEXTES[statut];
  const id = `${statut}-${declencheur?.variante ?? "outline"}`;
  const aujourdhui = jour(new Date());
  return (
    <Confirmation
      declencheur={
        declencheur ?? {
          libelle: LIBELLES_ACTION_STATUT[statut],
          icone: ICONES[statut],
          variante: "outline",
        }
      }
      titre={t.titre}
      message={t.message}
      action={changerStatut}
      cache={
        <>
          <input type="hidden" name="mandatId" value={mandat.id} />
          <input type="hidden" name="statut" value={statut} />
        </>
      }
      libelleConfirmer={t.confirmer}
      libelleEnCours="Changement…"
      destructif={statut === "termine" || statut === "en_resiliation"}
    >
      {motifRequis(statut) ? (
        <div className="space-y-1.5">
          <Label htmlFor={`motif-${id}`}>{t.question ?? "Motif"}</Label>
          <Input
            id={`motif-${id}`}
            name="motif"
            required
            minLength={3}
            maxLength={500}
            placeholder="ex. le client vend son entreprise"
          />
        </div>
      ) : null}
      {statut === "actif" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`debut-${id}`}>Début du mandat</Label>
          <Input
            id={`debut-${id}`}
            name="debut"
            type="date"
            required
            defaultValue={jour(mandat.debut) || aujourdhui}
          />
        </div>
      ) : statut === "termine" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`fin-${id}`}>Fin du mandat</Label>
          <Input
            id={`fin-${id}`}
            name="fin"
            type="date"
            required
            min={jour(mandat.debut) || undefined}
            defaultValue={aujourdhui}
            aria-describedby={mandat.debut ? `fin-${id}-aide` : undefined}
          />
          {mandat.debut ? (
            <p id={`fin-${id}-aide`} className="text-muted-foreground text-xs">
              Au plus tôt le jour du début ({formaterDate(mandat.debut)}).
            </p>
          ) : null}
        </div>
      ) : null}
    </Confirmation>
  );
}

export function StatutMandatCarte({
  mandat,
  transitions,
}: {
  mandat: FicheMandat;
  transitions: readonly StatutMandat[];
}) {
  return (
    <Card id="statut">
      <CardHeader>
        <CardTitle>Statut</CardTitle>
        <CardDescription>
          {mandat.statut === "en_preparation"
            ? "Activer le mandat demande un responsable et une date de début."
            : "Suspendre, résilier ou terminer demande un motif ; terminer est définitif."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {transitions.map((statut) => (
          <ChangerStatut key={statut} mandat={mandat} statut={statut} />
        ))}
      </CardContent>
    </Card>
  );
}
