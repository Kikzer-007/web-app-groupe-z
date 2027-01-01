import { Link2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LIBELLES_TYPE_LIEN } from "@/lib/clients/referentiels";
import { TYPES_LIEN } from "@/lib/clients/schema-fiche";

export type ClientTrouve = {
  id: string;
  numeroGroupe: string;
  nom: string;
  localite: string | null;
};

/** Formulaire GET de recherche, hors de la fenêtre (les formulaires ne s'imbriquent pas). */
const FORMULAIRE_RECHERCHE = "recherche-lien";

/**
 * Fenêtre « Lier un client » de l'aperçu (refonte UX). L'autre client se
 * cherche par nom, n° groupe ou localité (même recherche que la liste des
 * clients, sous RLS) : le champ de recherche appartient à un formulaire GET
 * distinct (attribut `form`), la page se recharge avec `?lien=` et la
 * fenêtre se rouvre avec les résultats à choisir. Sans recherche, le n°
 * groupe reste saisissable directement.
 */
export function FenetreLien({
  clientId,
  recherche,
  trouves,
  action,
}: {
  clientId: string;
  recherche: string | undefined;
  trouves: readonly ClientTrouve[];
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <>
      <form id={FORMULAIRE_RECHERCHE} method="get" hidden>
        <input type="hidden" name="onglet" value="apercu" />
      </form>
      <Fenetre
        declencheur={{ libelle: "Lier un client", icone: <Link2 aria-hidden="true" /> }}
        titre="Lier un client"
        description="Dirigeant, société du même groupe, membre de la famille…"
        action={action}
        cache={<input type="hidden" name="clientId" value={clientId} />}
        libelleValider="Ajouter le lien"
        libelleEnCours="Ajout…"
        ouvrirAuChargement={Boolean(recherche)}
      >
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1 space-y-1">
            <Label htmlFor="lien-recherche">Chercher l&apos;autre client</Label>
            <Input
              id="lien-recherche"
              name="lien"
              form={FORMULAIRE_RECHERCHE}
              defaultValue={recherche ?? ""}
              required
              minLength={2}
              maxLength={120}
              placeholder="Nom, n° groupe ou localité"
            />
          </div>
          <Button type="submit" variant="outline" form={FORMULAIRE_RECHERCHE}>
            <Search aria-hidden="true" />
            Chercher
          </Button>
        </div>
        {recherche && trouves.length > 0 ? (
          <fieldset className="max-h-72 space-y-2 overflow-y-auto">
            <legend className="mb-1 text-sm font-medium">Client à lier</legend>
            {trouves.map((c, i) => (
              <label
                key={c.id}
                className="border-border has-checked:border-foreground flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <input
                  type="radio"
                  name="cible"
                  value={c.numeroGroupe}
                  required
                  defaultChecked={trouves.length === 1 && i === 0}
                />
                <span className="min-w-0 break-words">
                  <span className="font-medium">{c.nom}</span>{" "}
                  <span className="text-muted-foreground font-mono text-xs">{c.numeroGroupe}</span>
                  {c.localite ? (
                    <span className="text-muted-foreground"> · {c.localite}</span>
                  ) : null}
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <>
            {recherche ? (
              <p className="text-muted-foreground text-sm" role="status">
                Aucun client trouvé parmi ceux que vous voyez.
              </p>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="lien-cible">Ou son n° groupe</Label>
              <Input
                id="lien-cible"
                name="cible"
                placeholder="Z-000123"
                required
                pattern="(Z-?|z-?)?[0-9]{1,6}"
                title="N° groupe : Z-000123, Z123 ou simplement 123"
                maxLength={8}
                autoComplete="off"
              />
            </div>
          </>
        )}
        <div className="space-y-1">
          <Label htmlFor="lien-type">Type de lien</Label>
          <NativeSelect id="lien-type" name="type" className="w-full" required>
            {TYPES_LIEN.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {LIBELLES_TYPE_LIEN[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="lien-libelle">Précision (facultatif)</Label>
          <Input id="lien-libelle" name="libelle" maxLength={120} />
        </div>
      </Fenetre>
    </>
  );
}
