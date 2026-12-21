import type { Metadata } from "next";
import Link from "next/link";
import { ListChecks } from "lucide-react";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { chargerChecklists } from "@/lib/qualite/service";
import { enregistrerChecklistAction, enregistrerPointAction, retirerPointAction } from "./actions";

export const metadata: Metadata = { title: "Listes de contrôle" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Listes de contrôle (FMS lot 5, étape 5.0 ; plan § 5.1 et § 6) : les points
 * qu'un contrôleur vérifie avant qu'une tâche « contrôle requis » se termine.
 * Modifier une liste ne change pas les contrôles déjà faits.
 */
export default async function PageListesControle({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("qualite.parametrer", "/administration/listes-controle");
  const { message, erreur } = lireRetours(await searchParams);
  const [listes, prestations] = await Promise.all([
    transactionPour(utilisateur.contexte, (tx) => chargerChecklists(tx)),
    db.prestation.findMany({
      where: { actif: true },
      orderBy: [{ entite: { code: "asc" } }, { ordre: "asc" }, { libelle: "asc" }],
      select: { id: true, libelle: true, entite: { select: { code: true } } },
    }),
  ]);

  const selectPrestation = (id: string, valeur: string | null) => (
    <NativeSelect id={id} name="prestationId" defaultValue={valeur ?? ""} className="w-full">
      <NativeSelectOption value="">Toutes les prestations</NativeSelectOption>
      {prestations.map((p) => (
        <NativeSelectOption key={p.id} value={p.id}>
          {p.libelle} ({ENTITES_UI[p.entite.code].libelle})
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Listes de contrôle" }]} />
      <div>
        <h1 id="titre" className="flex items-center gap-3 text-3xl">
          <ListChecks aria-hidden="true" className="size-7" />
          Listes de contrôle
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Les points que le contrôleur vérifie avant qu&apos;une tâche « contrôle requis » puisse
          être terminée. Une étape de processus choisit sa liste ; la tâche générée en hérite.
          Modifier une liste ne change pas les contrôles déjà faits. Chaque changement est
          journalisé.
        </p>
        <p className="mt-2 text-sm">
          <Link href="/administration/causes-anomalie" className="underline">
            Causes d&apos;anomalie
          </Link>{" "}
          : le référentiel que le contrôleur choisit pour chaque point non conforme.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Card>
        <CardHeader>
          <CardTitle>Nouvelle liste</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={enregistrerChecklistAction}
            className="grid gap-3 sm:grid-cols-[2fr_2fr_auto] sm:items-end"
            aria-label="Nouvelle liste de contrôle"
          >
            <input type="hidden" name="actif" value="on" />
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-libelle">Libellé</Label>
              <Input id="nouvelle-libelle" name="libelle" maxLength={120} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-prestation">Prestation</Label>
              {selectPrestation("nouvelle-prestation", null)}
            </div>
            <Button type="submit">Créer la liste</Button>
          </form>
        </CardContent>
      </Card>

      {listes.length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucune liste de contrôle.</p>
      ) : (
        listes.map((l) => (
          <Card key={l.id} id={`liste-${l.id}`}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg">{l.libelle}</h2>
                {l.actif ? null : <Badge variant="outline">Inactive</Badge>}
              </CardTitle>
              <CardDescription>
                {l.prestation
                  ? `${l.prestation.libelle} (${ENTITES_UI[l.prestation.entite.code].libelle})`
                  : "Toutes les prestations"}
                {` · ${l.points.length} point${l.points.length > 1 ? "s" : ""}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {l.points.length > 0 ? (
                <ol className="divide-y rounded-lg border">
                  {l.points.map((p, i) => (
                    <li key={p.id} className="flex flex-wrap items-start gap-3 px-3 py-2 text-sm">
                      <span className="text-muted-foreground w-6 tabular-nums">{i + 1}.</span>
                      <span className="min-w-0 flex-1">
                        {p.libelle}
                        {p.obligatoire ? null : (
                          <span className="text-muted-foreground"> (facultatif)</span>
                        )}
                      </span>
                      <details className="text-left">
                        <summary className="cursor-pointer underline">Modifier</summary>
                        <form
                          action={enregistrerPointAction}
                          className="mt-2 grid gap-2"
                          aria-label={`Modifier le point ${i + 1} de ${l.libelle}`}
                        >
                          <input type="hidden" name="checklistId" value={l.id} />
                          <input type="hidden" name="pointId" value={p.id} />
                          <Label htmlFor={`point-${p.id}`}>Point</Label>
                          <Input
                            id={`point-${p.id}`}
                            name="libelle"
                            defaultValue={p.libelle}
                            maxLength={300}
                            required
                          />
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              name="obligatoire"
                              defaultChecked={p.obligatoire}
                            />
                            Obligatoire
                          </label>
                          <Button type="submit" size="sm">
                            Enregistrer
                          </Button>
                        </form>
                        <form action={retirerPointAction} className="mt-2">
                          <input type="hidden" name="checklistId" value={l.id} />
                          <input type="hidden" name="pointId" value={p.id} />
                          <Button type="submit" size="sm" variant="outline">
                            Retirer le point {i + 1}
                          </Button>
                        </form>
                      </details>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-muted-foreground text-sm">Aucun point pour l&apos;instant.</p>
              )}
              <form
                action={enregistrerPointAction}
                className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end"
                aria-label={`Ajouter un point à ${l.libelle}`}
              >
                <input type="hidden" name="checklistId" value={l.id} />
                <div className="space-y-1.5">
                  <Label htmlFor={`ajout-${l.id}`}>Nouveau point</Label>
                  <Input id={`ajout-${l.id}`} name="libelle" maxLength={300} required />
                </div>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input type="checkbox" name="obligatoire" defaultChecked />
                  Obligatoire
                </label>
                <Button type="submit" variant="outline">
                  Ajouter le point
                </Button>
              </form>
              <details>
                <summary className="cursor-pointer text-sm underline">Modifier la liste</summary>
                <form
                  action={enregistrerChecklistAction}
                  className="mt-2 grid gap-3 sm:grid-cols-2"
                  aria-label={`Modifier la liste ${l.libelle}`}
                >
                  <input type="hidden" name="checklistId" value={l.id} />
                  <div className="space-y-1.5">
                    <Label htmlFor={`libelle-${l.id}`}>Libellé</Label>
                    <Input
                      id={`libelle-${l.id}`}
                      name="libelle"
                      defaultValue={l.libelle}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`prestation-${l.id}`}>Prestation</Label>
                    {selectPrestation(`prestation-${l.id}`, l.prestation?.id ?? null)}
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="actif" defaultChecked={l.actif} />
                    Active (proposée aux étapes et aux tâches)
                  </label>
                  <div>
                    <Button type="submit" size="sm">
                      Enregistrer la liste
                    </Button>
                  </div>
                </form>
              </details>
            </CardContent>
          </Card>
        ))
      )}
    </section>
  );
}
