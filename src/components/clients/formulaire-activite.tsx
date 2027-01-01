import type { EntiteCode } from "@/generated/prisma/enums";
import { Plus } from "lucide-react";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_TYPE_ACTIVITE, TYPES_ACTIVITE } from "@/lib/taches/regles";

/**
 * Ajout d'une activité (note, appel, courriel, rendez-vous, courrier) sur la
 * fiche : bouton « Noter une activité » qui ouvre une fenêtre (refonte UX),
 * l'historique reste en tête de l'onglet.
 */
export function FormulaireActivite({
  action,
  clientId,
  entites,
}: {
  action: (formData: FormData) => Promise<void>;
  clientId: string;
  entites: readonly EntiteCode[];
}) {
  return (
    <Fenetre
      declencheur={{
        libelle: "Noter une activité",
        icone: <Plus aria-hidden="true" />,
        variante: "default",
      }}
      titre="Nouvelle activité"
      description="Un appel, un courriel, un rendez-vous… pour garder la trace des échanges."
      action={action}
      cache={<input type="hidden" name="clientId" value={clientId} />}
      libelleValider="Ajouter l'activité"
      libelleEnCours="Ajout…"
      large
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="activite-type">Type d&apos;activité</Label>
          <NativeSelect id="activite-type" name="type" className="w-full" defaultValue="note">
            {TYPES_ACTIVITE.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {LIBELLES_TYPE_ACTIVITE[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="activite-entite">Visibilité</Label>
          <NativeSelect id="activite-entite" name="entite" className="w-full" defaultValue="">
            <NativeSelectOption value="">Groupe (toutes les entités)</NativeSelectOption>
            {entites.map((e) => (
              <NativeSelectOption key={e} value={e}>
                {ENTITES_UI[e].libelle} seulement
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="activite-titre">Titre de l&apos;activité</Label>
          <Input id="activite-titre" name="titre" required maxLength={200} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="activite-date">Date et heure</Label>
          <Input
            id="activite-date"
            name="date"
            type="datetime-local"
            aria-describedby="activite-date-aide"
          />
          <p id="activite-date-aide" className="text-muted-foreground text-xs">
            Vide : maintenant.
          </p>
        </div>
        <div className="space-y-1 md:col-span-2">
          <Label htmlFor="activite-contenu">Contenu</Label>
          <Textarea id="activite-contenu" name="contenu" rows={3} maxLength={5000} />
        </div>
      </div>
    </Fenetre>
  );
}
