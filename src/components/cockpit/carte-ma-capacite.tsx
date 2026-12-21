import Link from "next/link";
import { Gauge } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PastilleModule } from "@/components/ui/module";
import { pourcentCourt, taux } from "@/lib/capacite/regles";
import type { MaCapacite } from "@/lib/capacite/service";
import { formaterDate } from "@/lib/format";
import { heures } from "@/lib/taches/vues";

/**
 * Accueil, « Mon cockpit » (FMS lot 4, étape 4.0 ; plan § 6) : ma semaine et
 * mon mois face à ma capacité. Le mois en cours est ouvert : les heures en
 * attente de validation comptent, et la carte le dit.
 */
export function CarteMaCapacite({ capacite }: { capacite: MaCapacite }) {
  const { semaine, mois, seuils } = capacite;
  const ts = taux(semaine, { valideesSeules: false });
  const tm = taux(mois, { valideesSeules: false });
  const saisiesSemaine =
    semaine.clientsValides + semaine.clientsAutres + semaine.interneValides + semaine.interneAutres;
  const libelleMois = new Intl.DateTimeFormat("fr-CH", {
    month: "long",
    timeZone: "UTC",
  }).format(mois.du);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-lg">
          <PastilleModule module="equipe">
            <Gauge />
          </PastilleModule>
          Ma capacité
        </CardTitle>
        <CardDescription>
          Heures saisies face aux heures disponibles, jours fériés et absences déduits.{" "}
          <Link href="/temps" className="underline">
            Ma semaine
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        {capacite.sansContrat ? (
          <p className="text-muted-foreground">
            Aucun contrat n&apos;est saisi sur votre fiche : votre capacité n&apos;est pas connue.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-medium">Cette semaine</span>
                <span className="whitespace-nowrap">
                  {saisiesSemaine === 0 ? "0 h saisie" : `${heures(saisiesSemaine)} saisies`} sur{" "}
                  {semaine.capacite === 0 ? "0 h" : heures(semaine.capacite)}
                </span>
              </p>
              <Barre part={ts.occupation} libelle="Heures saisies cette semaine" />
              <p className="text-muted-foreground">
                Charge prévue : {semaine.prevues > 0 ? heures(semaine.prevues) : "aucune"}
                {ts.charge !== null && ts.charge > seuils.surcharge ? (
                  <span className="text-danger font-medium"> · au-delà de votre capacité</span>
                ) : null}
                {semaine.tachesSansPrevision > 0
                  ? ` · ${semaine.tachesSansPrevision} tâche${semaine.tachesSansPrevision > 1 ? "s" : ""} sans temps prévu`
                  : null}
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-medium first-letter:uppercase">{libelleMois}</p>
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border p-3">
                  <dt className="text-muted-foreground text-xs">Taux d&apos;occupation</dt>
                  <dd className="text-xl font-semibold">{pourcentCourt(tm.occupation)}</dd>
                </div>
                <div className="rounded-lg border p-3">
                  <dt className="text-muted-foreground text-xs">Taux productif</dt>
                  <dd className="text-xl font-semibold">{pourcentCourt(tm.productif)}</dd>
                  <dd className="text-muted-foreground text-xs">
                    cible {pourcentCourt(seuils.cibleProductif)}
                  </dd>
                </div>
              </dl>
              <p className="text-muted-foreground text-xs">
                Mois en cours : les heures en attente de validation comptent.
              </p>
            </div>
          </>
        )}
        {capacite.prochains.length > 0 ? (
          <div className="space-y-1">
            <p className="font-medium">Prochains jours non travaillés</p>
            <ul className="text-muted-foreground space-y-1">
              {capacite.prochains.map((p) => (
                <li key={`${p.libelle}-${p.du.toISOString()}`}>
                  {formaterDate(p.du)}
                  {p.au.getTime() !== p.du.getTime() ? ` au ${formaterDate(p.au)}` : ""} ·{" "}
                  {p.libelle}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Barre({ part, libelle }: { part: number | null; libelle: string }) {
  const valeur = part === null ? 0 : Math.round(part * 100);
  return (
    <div
      role="meter"
      aria-label={libelle}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(valeur, 100)}
      aria-valuetext={pourcentCourt(part)}
      className="bg-muted h-2 overflow-hidden rounded-full"
    >
      <div
        className="h-full rounded-full bg-(--module-equipe)"
        style={{ width: `${Math.min(valeur, 100)}%` }}
      />
    </div>
  );
}
