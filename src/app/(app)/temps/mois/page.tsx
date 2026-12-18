import type { Metadata } from "next";
import { Lock, LockOpen } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { OngletsTemps } from "@/components/temps/onglets-temps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { EnTeteModule } from "@/components/ui/module";
import { exiger } from "@/lib/authz";
import { formaterDateHeure } from "@/lib/format";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  bornesMois,
  cleJour,
  heuresMinutes,
  libelleMois,
  moisFerme,
  moisRecents,
} from "@/lib/temps/regles";
import { lire } from "@/lib/temps/service";
import { chargerEtatMois } from "@/lib/temps/validation";
import { verrouillerMoisAction } from "./actions";

export const metadata: Metadata = { title: "Mois et export des temps" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Verrouillage du mois et export des temps (FMS lot 2, étape 2.6, écran 8) :
 * pour la direction, l'état des mois récents (heures en brouillon, soumises,
 * validées, refusées ; qui n'a pas soumis), puis le verrouillage.
 */
export default async function PageMoisTemps({ searchParams }: Props) {
  const { utilisateur } = await exiger("temps.verrouiller", "/temps/mois");
  const { message, erreur } = lireRetours(await searchParams);
  const aujourdhui = aujourdhuiUtc();
  const etats = await lire(utilisateur, (tx) => chargerEtatMois(tx, moisRecents(aujourdhui)));
  const peutExporter = utilisateur.permissions.includes("temps.exporter");

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="taches"
        icone={<Lock />}
        titre="Mois et export des temps"
        description="Un mois se verrouille dès le 6 du mois suivant, quand plus aucune heure n'attend de validation. Verrouillé, plus rien ne change sur ses jours."
      />
      <OngletsTemps actif="mois" verrouillage />
      <Retours message={message} erreur={erreur} />

      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[48rem] text-sm">
          <caption className="sr-only">État des mois récents</caption>
          <thead className="bg-muted/50 text-left">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">
                Mois
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Brouillon
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Refusées
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Soumises
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Validées
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Non soumises
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Verrouillage
              </th>
            </tr>
          </thead>
          <tbody>
            {etats.map((e) => {
              const { du, au } = bornesMois(e.mois);
              const ouvert = !moisFerme(e.mois, aujourdhui);
              return (
                <tr key={e.mois} className="border-t align-top">
                  <th scope="row" className="px-4 py-3 text-left font-medium capitalize">
                    {libelleMois(e.mois)}
                    {peutExporter ? (
                      <Exporter
                        route="/api/temps/export"
                        parametres={{ du: cleJour(du), au: cleJour(au) }}
                        libelle="Exporter"
                        className="mt-2"
                      />
                    ) : null}
                  </th>
                  <td className="px-2 py-3 text-right tabular-nums">
                    {heuresMinutes(e.parStatut.brouillon)}
                  </td>
                  <td className="px-2 py-3 text-right tabular-nums">
                    {heuresMinutes(e.parStatut.refuse)}
                  </td>
                  <td className="px-2 py-3 text-right tabular-nums">
                    {heuresMinutes(e.parStatut.soumis)}
                  </td>
                  <td className="px-2 py-3 text-right tabular-nums">
                    {heuresMinutes(e.parStatut.valide)}
                  </td>
                  <td className="px-4 py-3">
                    {e.enRetard.length ? (
                      <ul className="space-y-0.5">
                        {e.enRetard.map((p) => (
                          <li key={p.nom}>
                            {p.nom} · {heuresMinutes(p.minutes)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {e.verrouille ? (
                      <div className="space-y-2">
                        <Badge variant="secondary">
                          <Lock aria-hidden="true" />
                          Verrouillé
                        </Badge>
                        <p className="text-muted-foreground text-xs">
                          le {formaterDateHeure(e.verrouille.le)}
                          {e.verrouille.par ? ` par ${e.verrouille.par}` : ""}
                        </p>
                        <form action={verrouillerMoisAction}>
                          <input type="hidden" name="mois" value={e.mois} />
                          <Button
                            type="submit"
                            name="intention"
                            value="deverrouiller"
                            variant="ghost"
                            size="sm"
                          >
                            <LockOpen aria-hidden="true" />
                            Déverrouiller
                            <span className="sr-only"> {libelleMois(e.mois)}</span>
                          </Button>
                        </form>
                      </div>
                    ) : ouvert ? (
                      <span className="text-muted-foreground">Saisie encore ouverte</span>
                    ) : (
                      <form action={verrouillerMoisAction}>
                        <input type="hidden" name="mois" value={e.mois} />
                        <Button
                          type="submit"
                          name="intention"
                          value="verrouiller"
                          size="sm"
                          disabled={e.parStatut.soumis > 0}
                        >
                          <Lock aria-hidden="true" />
                          Verrouiller
                          <span className="sr-only"> {libelleMois(e.mois)}</span>
                        </Button>
                        {e.parStatut.soumis > 0 ? (
                          <p className="text-muted-foreground mt-1 text-xs">
                            Des heures attendent leur validation.
                          </p>
                        ) : null}
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
