import { TrendingUp, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formaterMontant } from "@/lib/format";
import {
  heuresEnTexte,
  libelleEtat,
  pourcent,
  type EtatBudget,
  type Seuils,
} from "@/lib/finances/regles";
import type { RentabiliteMandat as Rentabilite } from "@/lib/finances/service";
import { cn } from "@/lib/utils";

export const chf = (v: number | null) => (v === null ? "—" : formaterMontant(v, { devise: true }));
export const heures = (minutes: number | null) =>
  minutes === null ? "—" : `${heuresEnTexte(minutes)} h`;

export function PastilleEtat({ etat, seuils }: { etat: EtatBudget; seuils?: Seuils }) {
  if (etat === "sans_budget") {
    return <span className="text-muted-foreground text-xs">Sans budget</span>;
  }
  return (
    <Badge
      variant={etat === "depasse" ? "destructive" : "outline"}
      className={cn(etat === "avertissement" && "border-amber-400 bg-amber-50 text-amber-900")}
    >
      {libelleEtat(etat, seuils)}
    </Badge>
  );
}

/** Jauge de consommation du budget, plafonnée à l'affichage. */
function Jauge({
  libelle,
  part,
  seuils,
}: {
  libelle: string;
  part: number | null;
  seuils: Seuils;
}) {
  if (part === null) return null;
  const largeur = Math.min(100, Math.round(part * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span>{libelle}</span>
        <span className="tabular-nums">{pourcent(part)}</span>
      </div>
      <div
        className="bg-muted h-2 overflow-hidden rounded-full"
        role="meter"
        aria-label={libelle}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(part * 100)}
      >
        <div
          className={cn(
            "h-full rounded-full",
            part >= seuils.depassement
              ? "bg-danger"
              : part >= seuils.avertissement
                ? "bg-amber-500"
                : "bg-emerald-500",
          )}
          style={{ width: `${largeur}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Onglet Finances, partie rentabilité (FMS lot 3, étape 3.3 ; § 5.4 et § 6).
 * Heures validées (L3-6) face au budget, valeur du temps, honoraires,
 * taux de réalisation ; coût interne et marge pour la direction seule (L3-3).
 */
export function RentabiliteMandat({
  annee,
  rentabilite,
}: {
  annee: number;
  rentabilite: Rentabilite;
}) {
  const { sommes: s, budget: b, indicateurs: i } = rentabilite;
  const avecCout = s.coutInterne !== null;
  const tuiles: [string, string, string?][] = [
    [
      "Heures validées",
      heures(s.minutesValidees),
      b.minutes !== null ? `sur ${heures(b.minutes)} budgétées` : undefined,
    ],
    [
      "Valeur du temps",
      chf(s.valeurTemps),
      b.montant !== null ? `sur ${chf(b.montant)} prévus` : undefined,
    ],
    ["Honoraires facturés", chf(s.honoraires)],
    ["Taux de réalisation", pourcent(i.realisation), "honoraires ÷ valeur du temps"],
    ...(avecCout
      ? ([
          ["Coût interne", chf(s.coutInterne)],
          [
            "Marge",
            chf(i.marge),
            i.margePourcent !== null ? `${pourcent(i.margePourcent)} des honoraires` : undefined,
          ],
        ] as [string, string, string?][])
      : []),
  ];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <TrendingUp aria-hidden="true" className="size-4" />
            Rentabilité {annee}
          </CardTitle>
          <CardDescription>
            Heures validées seulement ; les heures soumises attendent leur validation.
            {avecCout ? " Coût interne au coût horaire complet de chaque collaborateur." : null}
          </CardDescription>
        </div>
        <PastilleEtat etat={i.etat} seuils={rentabilite.seuils} />
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {tuiles.map(([t, v, aide]) => (
            <div key={t} className="bg-muted/40 rounded-lg px-3 py-2">
              <dt className="text-muted-foreground text-xs">{t}</dt>
              <dd className="text-lg font-semibold tabular-nums">{v}</dd>
              {aide ? <dd className="text-muted-foreground text-xs">{aide}</dd> : null}
            </div>
          ))}
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          <Jauge
            libelle="Budget en heures consommé"
            part={i.consommationHeures}
            seuils={rentabilite.seuils}
          />
          <Jauge
            libelle="Budget en francs consommé"
            part={i.consommationMontant}
            seuils={rentabilite.seuils}
          />
        </div>
        {s.minutesSoumises > 0 || s.minutesSansTarif > 0 || (s.minutesSansCout ?? 0) > 0 ? (
          <ul className="space-y-1 text-xs">
            {s.minutesSoumises > 0 ? (
              <li className="text-muted-foreground">
                {heures(s.minutesSoumises)} soumises, en attente de validation (non comptées).
              </li>
            ) : null}
            {s.minutesSansTarif > 0 ? (
              <li className="flex items-center gap-1 text-amber-900">
                <TriangleAlert aria-hidden="true" className="size-3.5" />
                {heures(s.minutesSansTarif)} sans tarif horaire : non valorisées. Donnez un tarif à
                la prestation ou à la ligne de budget.
              </li>
            ) : null}
            {(s.minutesSansCout ?? 0) > 0 ? (
              <li className="flex items-center gap-1 text-amber-900">
                <TriangleAlert aria-hidden="true" className="size-3.5" />
                {heures(s.minutesSansCout)} sans coût horaire : le coût interne est sous-estimé.
                Saisissez le coût des collaborateurs concernés.
              </li>
            ) : null}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
