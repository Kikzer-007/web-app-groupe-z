import type { Metadata } from "next";
import { Bug } from "lucide-react";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { chargerCauses } from "@/lib/qualite/service";
import { enregistrerCauseAction } from "./actions";

export const metadata: Metadata = { title: "Causes d'anomalie" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Causes d'anomalie (FMS lot 5, étape 5.1 ; plan § 5.1 et § 6) : le
 * référentiel des statistiques qualité. Une cause utilisée ne s'efface pas :
 * elle se désactive.
 */
export default async function PageCausesAnomalie({ searchParams }: Props) {
  const { utilisateur } = await exiger("qualite.parametrer", "/administration/causes-anomalie");
  const { message, erreur } = lireRetours(await searchParams);
  const causes = await transactionPour(utilisateur.contexte, (tx) => chargerCauses(tx));

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Causes d'anomalie" }]} />
      <div>
        <h1 id="titre" className="flex items-center gap-3 text-3xl">
          <Bug aria-hidden="true" className="size-7" />
          Causes d&apos;anomalie
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Le contrôleur choisit une cause pour chaque point non conforme. Les statistiques de la
          page Qualité comptent les anomalies par cause, jamais par personne. Une cause déjà
          utilisée se désactive ; chaque changement est journalisé.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Card>
        <CardHeader>
          <CardTitle>Nouvelle cause</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={enregistrerCauseAction}
            className="grid gap-3 sm:grid-cols-[3fr_1fr_auto] sm:items-end"
            aria-label="Nouvelle cause d'anomalie"
          >
            <input type="hidden" name="actif" value="on" />
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-libelle">Libellé</Label>
              <Input id="nouvelle-libelle" name="libelle" maxLength={120} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-ordre">Ordre</Label>
              <Input
                id="nouvelle-ordre"
                name="ordre"
                type="number"
                min={0}
                max={999}
                defaultValue={(causes.at(-1)?.ordre ?? 0) + 1}
                required
              />
            </div>
            <Button type="submit">Ajouter</Button>
          </form>
        </CardContent>
      </Card>

      <ul className="space-y-3" aria-label="Causes d'anomalie">
        {causes.map((c) => (
          <li key={c.id} className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <form
              action={enregistrerCauseAction}
              className="grid gap-3 sm:grid-cols-[3fr_1fr_auto_auto] sm:items-end"
              aria-label={`Modifier la cause ${c.libelle}`}
            >
              <input type="hidden" name="causeId" value={c.id} />
              <div className="space-y-1.5">
                <Label htmlFor={`libelle-${c.id}`}>
                  Libellé {c.actif ? null : <Badge variant="secondary">Inactive</Badge>}
                  <span className="text-muted-foreground font-normal">
                    {" "}
                    · {c._count.anomalies} anomalie(s)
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
    </section>
  );
}
