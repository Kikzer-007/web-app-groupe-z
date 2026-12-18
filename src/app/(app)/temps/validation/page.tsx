import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { OngletsTemps } from "@/components/temps/onglets-temps";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EnTeteModule } from "@/components/ui/module";
import { exiger } from "@/lib/authz";
import { formaterDate } from "@/lib/format";
import { heuresMinutes, libelleSemaine, objetSaisie } from "@/lib/temps/regles";
import { lire } from "@/lib/temps/service";
import { chargerAValider } from "@/lib/temps/validation";
import { deciderAction } from "./actions";

export const metadata: Metadata = { title: "Heures à valider" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Validation des temps (FMS lot 2, étape 2.6, écran 7) : les semaines soumises
 * que l'on peut valider (responsable du mandat, direction), à valider ou à
 * refuser en lot, avec un motif pour le refus.
 */
export default async function PageValidationTemps({ searchParams }: Props) {
  const { utilisateur } = await exiger("temps.saisir", "/temps/validation");
  const { message, erreur } = lireRetours(await searchParams);
  const groupes = await lire(utilisateur, (tx) => chargerAValider(tx, utilisateur));
  const total = groupes.reduce((n, g) => n + g.saisies.length, 0);

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="taches"
        icone={<ClipboardCheck />}
        titre="Heures à valider"
        description="Les heures soumises de votre équipe : celles de vos mandats si vous en êtes responsable, toutes celles de vos entités pour la direction. Vos propres heures sont validées par quelqu'un d'autre."
      />
      <OngletsTemps
        actif="validation"
        verrouillage={utilisateur.permissions.includes("temps.verrouiller")}
      />
      <Retours message={message} erreur={erreur} />

      {groupes.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-6 text-sm">
            Aucune heure à valider.
          </CardContent>
        </Card>
      ) : (
        <form action={deciderAction} className="space-y-6">
          {groupes.map((g) => (
            <fieldset key={g.cle} className="rounded-xl border bg-white">
              <legend className="sr-only">
                {g.personne.prenom} {g.personne.nom}, {libelleSemaine(g.semaine)}
              </legend>
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
                <p className="font-medium">
                  {g.personne.prenom} {g.personne.nom}
                  <span className="text-muted-foreground ml-2 text-sm font-normal">
                    {libelleSemaine(g.semaine)}
                  </span>
                </p>
                <p className="text-sm tabular-nums">{heuresMinutes(g.minutes)}</p>
              </div>
              <table className="w-full text-sm">
                <caption className="sr-only">
                  Heures soumises de {g.personne.prenom} {g.personne.nom}
                </caption>
                <thead className="text-muted-foreground text-left text-xs">
                  <tr>
                    <th scope="col" className="w-10 px-4 py-2">
                      <span className="sr-only">Choisir</span>
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Jour
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Client, mandat ou activité
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Facturable
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Heures
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {g.saisies.map((s) => {
                    const objet = objetSaisie(s);
                    return (
                      <tr key={s.id} className="border-t align-top">
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            name="id"
                            value={s.id}
                            defaultChecked
                            aria-label={`${formaterDate(s.date)}, ${objet}`}
                          />
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">{formaterDate(s.date)}</td>
                        <td className="px-2 py-2">
                          {objet}
                          {s.commentaire ? (
                            <span className="text-muted-foreground block text-xs">
                              {s.commentaire}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-2">{s.facturable ? "Oui" : "Non"}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {heuresMinutes(s.minutes)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </fieldset>
          ))}

          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
            <Button type="submit" name="decision" value="valider">
              Valider les heures cochées
            </Button>
            <div className="min-w-72 flex-1 space-y-1">
              <Label htmlFor="motif">Motif du refus</Label>
              <Input
                id="motif"
                name="motif"
                maxLength={500}
                placeholder="Ex. : mandat erroné, merci de corriger"
              />
            </div>
            <Button type="submit" name="decision" value="refuser" variant="outline">
              Refuser les heures cochées
            </Button>
            <p className="text-muted-foreground w-full text-xs">
              {total} saisie{total > 1 ? "s" : ""} en attente. Une heure refusée revient à son
              auteur avec le motif ; il la corrige puis la soumet à nouveau.
            </p>
          </div>
        </form>
      )}
    </section>
  );
}
