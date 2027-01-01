import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type {
  EntiteCode,
  LancementProcessus,
  RecurrenceProcessus,
  RoleMembreMandat,
} from "@/generated/prisma/enums";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { LIBELLES_ROLE_MEMBRE } from "@/lib/mandats/regles";
import {
  LANCEMENTS,
  LIBELLES_LANCEMENT,
  LIBELLES_RECURRENCE,
  RECURRENCES,
} from "@/lib/processus/regles";
import { dureeEnHeures } from "@/lib/taches/regles";
import { enregistrerEtapeAction, enregistrerModeleAction } from "./actions";

/** Formulaires des modèles de processus (FMS lot 2, étape 2.3). */

export type PrestationChoix = { id: string; libelle: string; entite: EntiteCode };

type Modele = {
  id: string;
  libelle: string;
  description: string | null;
  prestationId: string | null;
  recurrence: RecurrenceProcessus;
  lancement: LancementProcessus;
  actif: boolean;
  entite: EntiteCode;
};

export function FormModele({
  modele,
  prestations,
  entites,
}: {
  modele?: Modele;
  prestations: readonly PrestationChoix[];
  entites: readonly EntiteCode[];
}) {
  const p = modele ? `modele-${modele.id}` : "modele-nouveau";
  return (
    <form action={enregistrerModeleAction} className="grid items-start gap-3 sm:grid-cols-3">
      {modele ? <input type="hidden" name="modeleId" value={modele.id} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          defaultValue={modele?.libelle}
          required
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-entite`}>Entité</Label>
        <NativeSelect
          id={`${p}-entite`}
          name="entite"
          defaultValue={
            modele?.entite ?? (entites.includes("fiduciaire") ? "fiduciaire" : entites[0])
          }
          className="w-full"
          disabled={Boolean(modele)}
          title={modele ? "L'entité d'un modèle ne change plus après sa création." : undefined}
        >
          {ORDRE_ENTITES.filter((e) => entites.includes(e) || e === modele?.entite).map((e) => (
            <NativeSelectOption key={e} value={e}>
              {ENTITES_UI[e].libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {/* L'entité d'un modèle ne change pas : le champ désactivé n'est pas envoyé. */}
        {modele ? <input type="hidden" name="entite" value={modele.entite} /> : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-recurrence`}>Rythme</Label>
        <NativeSelect
          id={`${p}-recurrence`}
          name="recurrence"
          defaultValue={modele?.recurrence ?? "annuelle"}
          className="w-full"
        >
          {RECURRENCES.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {LIBELLES_RECURRENCE[r]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-description`}>Description</Label>
        <Textarea
          id={`${p}-description`}
          name="description"
          rows={2}
          maxLength={2000}
          defaultValue={modele?.description ?? ""}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-prestation`}>Prestation liée</Label>
        <NativeSelect
          id={`${p}-prestation`}
          name="prestationId"
          defaultValue={modele?.prestationId ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Aucune</NativeSelectOption>
          {prestations
            .filter((x) => !modele || x.entite === modele.entite)
            .map((x) => (
              <NativeSelectOption key={x.id} value={x.id}>
                {x.libelle}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-lancement`}>Lancement</Label>
        <NativeSelect
          id={`${p}-lancement`}
          name="lancement"
          defaultValue={modele?.lancement ?? "manuel"}
          className="w-full"
          aria-describedby={`${p}-lancement-aide`}
        >
          {LANCEMENTS.map((l) => (
            <NativeSelectOption key={l} value={l}>
              {LIBELLES_LANCEMENT[l]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p id={`${p}-lancement-aide`} className="text-muted-foreground text-xs">
          Automatique : chaque matin pendant le premier mois de la période, sur les mandats actifs
          qui ont la prestation liée réalisée par nous. « Après la fin » convient au bouclement ou à
          la TVA (période écoulée).
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${p}-actif`} name="actif" defaultChecked={modele?.actif ?? true} />
        <Label htmlFor={`${p}-actif`}>Actif</Label>
      </div>
      <div className="sm:col-span-3">
        <Button type="submit" size="sm">
          {modele ? "Enregistrer le modèle" : "Créer le modèle"}
        </Button>
      </div>
    </form>
  );
}

export type EtapeFormulaire = {
  id: string;
  ordre: number;
  titre: string;
  description: string | null;
  role: RoleMembreMandat | null;
  delaiJours: number;
  dureePrevueMinutes: number | null;
  prestationId: string | null;
  dependDe: readonly string[];
  controleRequis?: boolean;
  checklistId?: string | null;
};

const ROLES: readonly RoleMembreMandat[] = [
  "responsable",
  "gestionnaire",
  "collaborateur",
  "controleur",
];

export function FormEtape({
  modeleId,
  etape,
  autres,
  prestations,
  ordreSuivant,
  checklists,
}: {
  modeleId: string;
  etape?: EtapeFormulaire;
  /** Listes de contrôle actives ; absent si le module Qualité est fermé. */
  checklists?: readonly { id: string; libelle: string }[];
  /** Les autres étapes du modèle, candidates comme dépendances. */
  autres: readonly { id: string; ordre: number; titre: string }[];
  prestations: readonly PrestationChoix[];
  ordreSuivant: number;
}) {
  const p = etape ? `etape-${etape.id}` : "etape-nouvelle";
  return (
    <form action={enregistrerEtapeAction} className="grid items-start gap-3 sm:grid-cols-6">
      <input type="hidden" name="modeleId" value={modeleId} />
      {etape ? <input type="hidden" name="etapeId" value={etape.id} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-ordre`}>Ordre</Label>
        <Input
          id={`${p}-ordre`}
          name="ordre"
          type="number"
          min={1}
          max={999}
          required
          defaultValue={etape?.ordre ?? ordreSuivant}
        />
      </div>
      <div className="space-y-1.5 sm:col-span-3">
        <Label htmlFor={`${p}-titre`}>Titre</Label>
        <Input
          id={`${p}-titre`}
          name="titre"
          required
          maxLength={200}
          defaultValue={etape?.titre}
        />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-role`}>Confiée à</Label>
        <NativeSelect
          id={`${p}-role`}
          name="role"
          defaultValue={etape?.role ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Responsable du mandat</NativeSelectOption>
          {ROLES.filter((r) => r !== "responsable").map((r) => (
            <NativeSelectOption key={r} value={r}>
              {LIBELLES_ROLE_MEMBRE[r]} du mandat
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5 sm:col-span-6">
        <Label htmlFor={`${p}-description`}>Consignes</Label>
        <Textarea
          id={`${p}-description`}
          name="description"
          rows={2}
          maxLength={2000}
          defaultValue={etape?.description ?? ""}
        />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-delai`}>Délai (jours ouvrables)</Label>
        <Input
          id={`${p}-delai`}
          name="delaiJours"
          type="number"
          min={0}
          max={365}
          required
          defaultValue={etape?.delaiJours ?? 5}
          aria-describedby={`${p}-delai-aide`}
        />
        <p id={`${p}-delai-aide`} className="text-muted-foreground text-xs">
          Après le lancement, ou après la fin des étapes dont elle dépend.
        </p>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-duree`}>Durée prévue (heures)</Label>
        <Input
          id={`${p}-duree`}
          name="dureePrevue"
          inputMode="decimal"
          placeholder="ex. 1,5"
          maxLength={20}
          aria-describedby={`${p}-duree-aide`}
          defaultValue={
            etape?.dureePrevueMinutes ? String(dureeEnHeures(etape.dureePrevueMinutes)) : ""
          }
        />
        <p id={`${p}-duree-aide`} className="text-muted-foreground text-xs">
          Facultative, par quarts d&apos;heure : « 1,5 », « 1:30 » ou « 45 min ».
        </p>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-prestation`}>Seulement si la prestation</Label>
        <NativeSelect
          id={`${p}-prestation`}
          name="prestationId"
          defaultValue={etape?.prestationId ?? ""}
          className="w-full"
          aria-describedby={`${p}-prestation-aide`}
        >
          <NativeSelectOption value="">Toujours</NativeSelectOption>
          {prestations.map((x) => (
            <NativeSelectOption key={x.id} value={x.id}>
              {x.libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p id={`${p}-prestation-aide`} className="text-muted-foreground text-xs">
          … est réalisée par nous sur le mandat.
        </p>
      </div>
      {checklists ? (
        <fieldset className="grid gap-3 sm:col-span-6 sm:grid-cols-6">
          <legend className="sr-only">Contrôle</legend>
          <div className="flex items-center gap-2 sm:col-span-2 sm:pt-7">
            <Checkbox
              id={`${p}-controle`}
              name="controleRequis"
              defaultChecked={etape?.controleRequis ?? false}
            />
            <Label htmlFor={`${p}-controle`}>Contrôle à quatre yeux requis</Label>
          </div>
          <div className="space-y-1.5 sm:col-span-4">
            <Label htmlFor={`${p}-checklist`}>Liste de contrôle</Label>
            <NativeSelect
              id={`${p}-checklist`}
              name="checklistId"
              defaultValue={etape?.checklistId ?? ""}
              className="w-full"
              aria-describedby={`${p}-checklist-aide`}
            >
              <NativeSelectOption value="">Sans liste (commentaire seul)</NativeSelectOption>
              {checklists.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <p id={`${p}-checklist-aide`} className="text-muted-foreground text-xs">
              La tâche ne se termine qu&apos;après un contrôle validé par une autre personne.
            </p>
          </div>
        </fieldset>
      ) : null}
      {autres.length > 0 ? (
        <fieldset className="sm:col-span-6">
          <legend className="mb-1.5 text-sm font-medium">Commence après</legend>
          <div className="flex max-h-48 flex-wrap gap-x-4 gap-y-2 overflow-y-auto">
            {autres.map((a) => (
              <div key={a.id} className="flex min-w-0 items-center gap-2">
                <Checkbox
                  id={`${p}-dep-${a.id}`}
                  name="dependDe"
                  value={a.id}
                  defaultChecked={etape?.dependDe.includes(a.id)}
                />
                <Label htmlFor={`${p}-dep-${a.id}`} className="font-normal">
                  {a.ordre}. {a.titre}
                </Label>
              </div>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="sm:col-span-6">
        <Button type="submit" size="sm">
          {etape ? "Enregistrer l'étape" : "Ajouter l'étape"}
        </Button>
      </div>
    </form>
  );
}
