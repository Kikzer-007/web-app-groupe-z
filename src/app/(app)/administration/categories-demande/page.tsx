import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { chargerCategories } from "@/lib/demandes/service";
import { enregistrerCategorieAction } from "./actions";

export const metadata: Metadata = { title: "Catégories de demandes" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Catégories de demandes (FMS lot 5, étape 5.2 ; plan § 5.2) : par entité,
 * avec le délai de réponse cible qui calcule l'échéance. Une catégorie
 * utilisée ne s'efface pas : elle se désactive.
 */
export default async function PageCategoriesDemande({ searchParams }: Props) {
  const { utilisateur } = await exiger("demande.parametrer", "/administration/categories-demande");
  const { message, erreur } = lireRetours(await searchParams);
  const categories = await transactionPour(utilisateur.contexte, (tx) =>
    chargerCategories(tx, utilisateur, false),
  );
  const entites = ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e));

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Catégories de demandes" }]} />
      <div>
        <h1 id="titre" className="flex items-center gap-3 text-3xl">
          <Inbox aria-hidden="true" className="size-7" />
          Catégories de demandes
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Chaque entité a ses catégories. Le délai, en jours ouvrables, donne l&apos;échéance
          d&apos;une nouvelle demande ; le responsable peut la changer. Une catégorie utilisée se
          désactive ; chaque changement est journalisé.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Card>
        <CardHeader>
          <CardTitle>Nouvelle catégorie</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={enregistrerCategorieAction}
            className="grid gap-3 sm:grid-cols-[1fr_2fr_1fr_1fr_auto] sm:items-end"
            aria-label="Nouvelle catégorie de demande"
          >
            <input type="hidden" name="actif" value="on" />
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-entite">Entité</Label>
              <NativeSelect id="nouvelle-entite" name="entite" required className="w-full">
                {entites.map((e) => (
                  <NativeSelectOption key={e} value={e}>
                    {ENTITES_UI[e].libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-libelle">Libellé</Label>
              <Input id="nouvelle-libelle" name="libelle" maxLength={120} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-delai">Délai (jours)</Label>
              <Input
                id="nouvelle-delai"
                name="delaiJours"
                type="number"
                min={0}
                max={120}
                defaultValue={5}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-ordre">Ordre</Label>
              <Input
                id="nouvelle-ordre"
                name="ordre"
                type="number"
                min={0}
                max={999}
                defaultValue={50}
                required
              />
            </div>
            <Button type="submit">Ajouter</Button>
          </form>
        </CardContent>
      </Card>

      {entites.map((e) => {
        const liste = categories.filter((c) => c.entite.code === e);
        return (
          <section key={e} aria-labelledby={`titre-${e}`} className="space-y-3">
            <h2 id={`titre-${e}`} className="text-lg font-medium">
              {ENTITES_UI[e].libelle}
            </h2>
            {liste.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aucune catégorie.</p>
            ) : (
              <ul className="space-y-3" aria-label={`Catégories ${ENTITES_UI[e].libelle}`}>
                {liste.map((c) => (
                  <li key={c.id} className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
                    <form
                      action={enregistrerCategorieAction}
                      className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto_auto] sm:items-end"
                      aria-label={`Modifier la catégorie ${c.libelle} (${ENTITES_UI[e].libelle})`}
                    >
                      <input type="hidden" name="categorieId" value={c.id} />
                      <input type="hidden" name="entite" value={e} />
                      <div className="space-y-1.5">
                        <Label htmlFor={`libelle-${c.id}`}>
                          Libellé {c.actif ? null : <Badge variant="secondary">Inactive</Badge>}
                          <span className="text-muted-foreground font-normal">
                            {" "}
                            · {c._count.demandes} demande(s)
                          </span>
                        </Label>
                        <Input
                          id={`libelle-${c.id}`}
                          name="libelle"
                          maxLength={120}
                          defaultValue={c.libelle}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`delai-${c.id}`}>Délai (jours)</Label>
                        <Input
                          id={`delai-${c.id}`}
                          name="delaiJours"
                          type="number"
                          min={0}
                          max={120}
                          defaultValue={c.delaiJours}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`ordre-${c.id}`}>Ordre</Label>
                        <Input
                          id={`ordre-${c.id}`}
                          name="ordre"
                          type="number"
                          min={0}
                          max={999}
                          defaultValue={c.ordre}
                          required
                        />
                      </div>
                      <label className="flex items-center gap-2 pb-2 text-sm">
                        <input type="checkbox" name="actif" defaultChecked={c.actif} />
                        Active
                      </label>
                      <Button type="submit" variant="outline">
                        Enregistrer
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </section>
  );
}
