import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { CANAUX, LIBELLES_CANAL } from "@/lib/demandes/regles";

export type CategorieSaisie = {
  id: string;
  libelle: string;
  delaiJours: number;
  entite: { code: EntiteCode };
};

/**
 * Saisie d'une demande en une ligne (FMS lot 5, étape 5.2 ; plan § 6) :
 * client, catégorie, objet, canal. Le reste est prérempli : reçue
 * aujourd'hui, échéance selon le délai de la catégorie, moi comme
 * responsable. L'entité suit la catégorie.
 */
export function SaisieDemande({
  action,
  retour,
  categories,
  clientId,
  prefixe = "demande",
}: {
  action: (formData: FormData) => Promise<void>;
  retour: string;
  categories: readonly CategorieSaisie[];
  /** Fiche client ou mandat : le client est connu. */
  clientId?: string;
  prefixe?: string;
}) {
  const id = (champ: string) => `${prefixe}-${champ}`;
  return (
    <form action={action} className="space-y-3" aria-label="Nouvelle demande">
      <input type="hidden" name="retour" value={retour} />
      {clientId ? <input type="hidden" name="clientId" value={clientId} /> : null}
      <div
        className={
          clientId
            ? "grid gap-3 sm:grid-cols-2 sm:items-end xl:grid-cols-[2fr_3fr_1fr_auto]"
            : "grid gap-3 sm:grid-cols-2 sm:items-end xl:grid-cols-[1fr_2fr_3fr_1fr_auto]"
        }
      >
        {clientId ? null : (
          <div className="space-y-1.5">
            <Label htmlFor={id("client")}>N° client</Label>
            <Input
              id={id("client")}
              name="clientNumero"
              placeholder="Z-000123"
              required
              autoComplete="off"
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={id("categorie")}>Catégorie</Label>
          <ChoixCategorie id={id("categorie")} categories={categories} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("objet")}>Objet</Label>
          <Input id={id("objet")} name="objet" maxLength={200} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("canal")}>Canal</Label>
          <NativeSelect id={id("canal")} name="canal" defaultValue="email" className="w-full">
            {CANAUX.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {LIBELLES_CANAL[c]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit">Enregistrer</Button>
      </div>
      <details>
        <summary className="text-muted-foreground cursor-pointer text-sm underline">
          Détail et dates
        </summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor={id("detail")}>Détail</Label>
            <Textarea id={id("detail")} name="detail" rows={2} maxLength={4000} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={id("recue")}>Reçue le</Label>
            <Input id={id("recue")} name="recueLe" type="date" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={id("echeance")}>Échéance</Label>
            <Input
              id={id("echeance")}
              name="echeance"
              type="date"
              aria-describedby={id("echeance-aide")}
            />
            <p id={id("echeance-aide")} className="text-muted-foreground text-xs">
              Vide : selon le délai de la catégorie, en jours ouvrables.
            </p>
          </div>
        </div>
      </details>
    </form>
  );
}

function ChoixCategorie({
  id,
  categories,
}: {
  id: string;
  categories: readonly CategorieSaisie[];
}) {
  const entites = ORDRE_ENTITES.filter((e) => categories.some((c) => c.entite.code === e));
  return (
    <NativeSelect id={id} name="categorieId" required className="w-full">
      <NativeSelectOption value="">Choisir…</NativeSelectOption>
      {entites.map((e) => (
        <NativeSelectOptGroup key={e} label={ENTITES_UI[e].libelle}>
          {categories
            .filter((c) => c.entite.code === e)
            .map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.libelle} ({c.delaiJours} j)
              </NativeSelectOption>
            ))}
        </NativeSelectOptGroup>
      ))}
    </NativeSelect>
  );
}

/**
 * Champs d'une demande pour la fenêtre « Nouvelle demande » d'une fiche
 * client ou mandat (refonte UX) : le client est connu ; mêmes noms de champs
 * que la saisie en une ligne, même action serveur.
 */
export function ChampsDemande({
  categories,
  prefixe = "demande",
}: {
  categories: readonly CategorieSaisie[];
  prefixe?: string;
}) {
  const id = (champ: string) => `${prefixe}-${champ}`;
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={id("categorie")}>Catégorie</Label>
        <ChoixCategorie id={id("categorie")} categories={categories} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("objet")}>Objet</Label>
        <Input id={id("objet")} name="objet" maxLength={200} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("canal")}>Canal</Label>
        <NativeSelect id={id("canal")} name="canal" defaultValue="email" className="w-full">
          {CANAUX.map((c) => (
            <NativeSelectOption key={c} value={c}>
              {LIBELLES_CANAL[c]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("detail")}>Détail (facultatif)</Label>
        <Textarea id={id("detail")} name="detail" rows={3} maxLength={4000} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={id("recue")}>Reçue le</Label>
          <Input id={id("recue")} name="recueLe" type="date" aria-describedby={id("recue-aide")} />
          <p id={id("recue-aide")} className="text-muted-foreground text-xs">
            Vide : aujourd&apos;hui.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("echeance")}>Échéance</Label>
          <Input
            id={id("echeance")}
            name="echeance"
            type="date"
            aria-describedby={id("echeance-aide")}
          />
          <p id={id("echeance-aide")} className="text-muted-foreground text-xs">
            Vide : selon le délai de la catégorie, en jours ouvrables.
          </p>
        </div>
      </div>
    </>
  );
}
