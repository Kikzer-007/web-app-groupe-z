import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { LIBELLES_TRI, TRIS, type ParametresListe } from "@/lib/clients/recherche";
import { LIBELLES_STATUT_CLIENT } from "@/lib/clients/referentiels";
import type { EntiteCode } from "@/generated/prisma/enums";

export type Conseiller = { id: string; prenom: string; nom: string };

/**
 * Formulaire GET de la liste : la recherche et les filtres vivent dans l'URL,
 * donc se partagent et survivent au rafraîchissement. Sans JavaScript, le
 * bouton « Rechercher » suffit.
 */
export function FiltresListe({
  params,
  conseillers,
  entitesVisibles,
}: {
  params: ParametresListe;
  conseillers: Conseiller[];
  entitesVisibles: readonly EntiteCode[];
}) {
  return (
    <form
      method="get"
      action="/clients"
      role="search"
      aria-label="Rechercher et filtrer les clients"
      className="border-border bg-muted/30 grid gap-3 rounded-xl border p-4 md:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto]"
    >
      <div className="space-y-1.5">
        <Label htmlFor="q">Recherche</Label>
        <Input
          id="q"
          name="q"
          type="search"
          defaultValue={params.q}
          placeholder="Nom, raison sociale, IDE, e-mail, n° groupe"
          aria-describedby="q-aide"
          autoComplete="off"
        />
        <p id="q-aide" className="text-muted-foreground text-xs">
          Tolère les accents et les fautes ; « Z-123 » ou « 123 » pour un n° groupe.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="entite">Entité</Label>
        <NativeSelect
          id="entite"
          name="entite"
          defaultValue={params.entite ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Toutes</NativeSelectOption>
          {ORDRE_ENTITES.filter((c) => entitesVisibles.includes(c)).map((c) => (
            <NativeSelectOption key={c} value={c}>
              {ENTITES_UI[c].libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="conseiller">Conseiller</Label>
        <NativeSelect
          id="conseiller"
          name="conseiller"
          defaultValue={params.conseiller ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Tous</NativeSelectOption>
          {conseillers.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.nom} {c.prenom}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="statut">Statut</Label>
        <NativeSelect
          id="statut"
          name="statut"
          defaultValue={params.statut ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Actifs et prospects</NativeSelectOption>
          {(["prospect", "actif", "inactif", "efface"] as const).map((s) => (
            <NativeSelectOption key={s} value={s}>
              {LIBELLES_STATUT_CLIENT[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="potentiel">Potentiel</Label>
        <NativeSelect
          id="potentiel"
          name="potentiel"
          defaultValue={params.potentiel ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Tous</NativeSelectOption>
          <NativeSelectOption value="eleve">Potentiel élevé</NativeSelectOption>
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tri">Tri</Label>
        <NativeSelect id="tri" name="tri" defaultValue={params.tri} className="w-full">
          {TRIS.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {LIBELLES_TRI[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex items-end">
        <Button type="submit" className="w-full md:w-auto">
          <Search aria-hidden="true" />
          Rechercher
        </Button>
      </div>
    </form>
  );
}
