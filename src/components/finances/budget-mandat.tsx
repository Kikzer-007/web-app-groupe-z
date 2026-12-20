import { ChevronLeft, ChevronRight, PiggyBank } from "lucide-react";
import Link from "next/link";
import {
  copierBudgetAction,
  enregistrerLigneBudgetAction,
  supprimerLigneBudgetAction,
} from "@/app/(app)/mandats/[id]/actions-finances";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ModeFacturation } from "@/generated/prisma/enums";
import { formaterMontant } from "@/lib/format";
import { heuresEnTexte, tarifRetenu, totalBudget } from "@/lib/finances/regles";
import type { BudgetMandat as Budget } from "@/lib/finances/service";
import { cn } from "@/lib/utils";

const chf = (v: { toString(): string } | number | null | undefined) =>
  v === null || v === undefined ? "—" : formaterMontant(Number(v.toString()), { devise: true });

const AIDE_MONTANT: Record<ModeFacturation, string> = {
  forfait: "Mandat au forfait : les honoraires prévus sont le forfait de l'année.",
  temps_passe:
    "Mandat au temps passé : les honoraires prévus sont une estimation (heures × tarif).",
  mixte: "Mandat mixte : forfait pour certaines prestations, temps passé pour les autres.",
};

/**
 * Onglet Finances de la fiche mandat, partie budget (FMS lot 3, étape 3.0 ;
 * docs/plans/fms-lot-3.md § 5.2 et § 6). Une ligne par prestation (ou pour
 * tout le mandat) et par année civile (L3-4). Le responsable du mandat et la
 * direction le tiennent ; la base le vérifie.
 */
export function BudgetMandat({
  mandatId,
  annee,
  budget,
  peutGerer,
  modeFacturation,
}: {
  mandatId: string;
  annee: number;
  budget: Budget;
  peutGerer: boolean;
  modeFacturation: ModeFacturation | null;
}) {
  const total = totalBudget(budget.lignes);
  const prises = new Set(budget.lignes.map((l) => l.prestation?.id ?? null));
  const disponibles = budget.prestations.filter((p) => !prises.has(p.id));
  const autresAnnees = budget.anneesBudgetees.filter((a) => a !== annee);
  const lienAnnee = (a: number) => `/mandats/${mandatId}?onglet=finances&annee=${a}`;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <PiggyBank aria-hidden="true" className="size-4" />
            Budget {annee}
          </CardTitle>
          <CardDescription>
            Heures et honoraires prévus pour l&apos;année civile, par prestation.
            {modeFacturation ? ` ${AIDE_MONTANT[modeFacturation]}` : null}
          </CardDescription>
        </div>
        <nav aria-label="Année du budget" className="flex items-center gap-1">
          <Link
            href={lienAnnee(annee - 1)}
            className={buttonVariants({ variant: "ghost", size: "icon" })}
            aria-label={`Budget ${annee - 1}`}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <span className="min-w-12 text-center text-sm font-medium tabular-nums">{annee}</span>
          <Link
            href={lienAnnee(annee + 1)}
            className={buttonVariants({ variant: "ghost", size: "icon" })}
            aria-label={`Budget ${annee + 1}`}
          >
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["Heures budgétées", total.minutes ? `${heuresEnTexte(total.minutes)} h` : "—"],
            ["Honoraires prévus", total.montant ? chf(total.montant) : "—"],
            ["Lignes", String(budget.lignes.length)],
          ].map(([t, v]) => (
            <div key={t} className="bg-muted/40 rounded-lg px-3 py-2">
              <dt className="text-muted-foreground text-xs">{t}</dt>
              <dd className="text-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>

        {budget.lignes.length === 0 ? (
          <p className="text-muted-foreground">
            Aucun budget pour {annee}.
            {peutGerer
              ? " Ajoutez une ligne ci-dessous, ou reprenez celui d'une autre année."
              : null}
          </p>
        ) : peutGerer ? (
          <ul className="space-y-3" aria-label={`Lignes du budget ${annee}`}>
            {budget.lignes.map((l) => (
              <li key={l.id}>
                <LigneModifiable mandatId={mandatId} annee={annee} ligne={l} />
              </li>
            ))}
          </ul>
        ) : (
          <TableauLecture lignes={budget.lignes} />
        )}

        {peutGerer && (disponibles.length > 0 || !prises.has(null)) ? (
          <form
            action={enregistrerLigneBudgetAction}
            className="space-y-3 rounded-lg border border-dashed p-4"
            aria-labelledby="titre-ajout-budget"
          >
            <h3 id="titre-ajout-budget" className="font-medium">
              Ajouter une ligne
            </h3>
            <input type="hidden" name="mandatId" value={mandatId} />
            <input type="hidden" name="annee" value={annee} />
            <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="budget-prestation">Prestation</Label>
                <NativeSelect id="budget-prestation" name="prestationId" className="w-full">
                  {!prises.has(null) ? (
                    <NativeSelectOption value="">Tout le mandat</NativeSelectOption>
                  ) : null}
                  {disponibles.map((p) => (
                    <NativeSelectOption key={p.id} value={p.id}>
                      {p.libelle}
                      {p.tarifHoraireVente ? ` (${chf(p.tarifHoraireVente)}/h)` : ""}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="budget-heures">Heures</Label>
                <Input id="budget-heures" name="heures" inputMode="decimal" placeholder="40" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="budget-montant">Honoraires prévus (CHF)</Label>
                <Input id="budget-montant" name="montant" inputMode="decimal" placeholder="6000" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="budget-tarif">Tarif horaire (CHF)</Label>
                <Input
                  id="budget-tarif"
                  name="tarifHoraire"
                  inputMode="decimal"
                  placeholder="Celui de la prestation"
                  aria-describedby="aide-budget-tarif"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="budget-remarque">Remarque</Label>
              <Input id="budget-remarque" name="remarque" maxLength={500} />
            </div>
            <p id="aide-budget-tarif" className="text-muted-foreground text-xs">
              Le tarif horaire est facultatif : sans lui, les heures de l&apos;année sont valorisées
              au tarif de la prestation.
            </p>
            <Button type="submit">Ajouter</Button>
          </form>
        ) : null}

        {peutGerer && autresAnnees.length > 0 ? (
          <form
            action={copierBudgetAction}
            className="flex flex-wrap items-end gap-3"
            aria-label="Reprendre un budget"
          >
            <input type="hidden" name="mandatId" value={mandatId} />
            <input type="hidden" name="vers" value={annee} />
            <div className="space-y-1.5">
              <Label htmlFor="budget-copie">Reprendre le budget de</Label>
              <NativeSelect id="budget-copie" name="de" defaultValue={String(autresAnnees[0])}>
                {autresAnnees.map((a) => (
                  <NativeSelectOption key={a} value={String(a)}>
                    {a}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button type="submit" variant="outline">
              Reprendre pour {annee}
            </Button>
            <p className="text-muted-foreground w-full text-xs">
              Seules les lignes absentes de {annee} sont reprises ; les autres restent telles
              quelles.
            </p>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

type Ligne = Budget["lignes"][number];

const libelleLigne = (l: Ligne) => l.prestation?.libelle ?? "Tout le mandat";

function TableauLecture({ lignes }: { lignes: Ligne[] }) {
  return (
    <table className="w-full">
      <thead>
        <tr className="text-muted-foreground text-left text-xs">
          <th scope="col" className="py-1.5 font-medium">
            Prestation
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Heures
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Honoraires prévus
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Tarif horaire
          </th>
          <th scope="col" className="py-1.5 pl-4 font-medium">
            Remarque
          </th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l) => {
          const tarif = tarifRetenu(l, l.prestation);
          return (
            <tr key={l.id} className="border-t">
              <th scope="row" className="py-1.5 text-left font-normal">
                {libelleLigne(l)}
              </th>
              <td className="py-1.5 text-right tabular-nums">
                {l.minutes === null ? "—" : `${heuresEnTexte(l.minutes)} h`}
              </td>
              <td className="py-1.5 text-right tabular-nums">{chf(l.montant)}</td>
              <td className="py-1.5 text-right tabular-nums">
                {tarif === null ? "—" : chf(tarif)}
                {l.tarifHoraire === null && tarif !== null ? (
                  <span className="text-muted-foreground block text-xs">de la prestation</span>
                ) : null}
              </td>
              <td className="text-muted-foreground py-1.5 pl-4">{l.remarque ?? ""}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function LigneModifiable({
  mandatId,
  annee,
  ligne,
}: {
  mandatId: string;
  annee: number;
  ligne: Ligne;
}) {
  const libelle = libelleLigne(ligne);
  const id = (champ: string) => `budget-${ligne.id}-${champ}`;
  return (
    <form
      action={enregistrerLigneBudgetAction}
      className="bg-muted/30 space-y-3 rounded-lg p-4"
      aria-label={`Budget ${annee} : ${libelle}`}
    >
      <input type="hidden" name="id" value={ligne.id} />
      <input type="hidden" name="mandatId" value={mandatId} />
      <input type="hidden" name="annee" value={annee} />
      <input type="hidden" name="prestationId" value={ligne.prestation?.id ?? ""} />
      <p className="font-medium">{libelle}</p>
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor={id("heures")}>Heures</Label>
          <Input
            id={id("heures")}
            name="heures"
            inputMode="decimal"
            defaultValue={heuresEnTexte(ligne.minutes)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("montant")}>Honoraires prévus (CHF)</Label>
          <Input
            id={id("montant")}
            name="montant"
            inputMode="decimal"
            defaultValue={ligne.montant?.toString() ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("tarif")}>Tarif horaire (CHF)</Label>
          <Input
            id={id("tarif")}
            name="tarifHoraire"
            inputMode="decimal"
            defaultValue={ligne.tarifHoraire?.toString() ?? ""}
            placeholder={
              ligne.prestation?.tarifHoraireVente
                ? `${ligne.prestation.tarifHoraireVente.toString()} (prestation)`
                : "Aucun"
            }
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("remarque")}>Remarque</Label>
          <Input
            id={id("remarque")}
            name="remarque"
            maxLength={500}
            defaultValue={ligne.remarque ?? ""}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm">
          Enregistrer
        </Button>
        <Button
          type="submit"
          size="sm"
          variant="ghost"
          formAction={supprimerLigneBudgetAction}
          className={cn("text-destructive")}
        >
          Supprimer
        </Button>
        {ligne.modifiePar ? (
          <span className="text-muted-foreground text-xs">
            Modifiée par {ligne.modifiePar.prenom} {ligne.modifiePar.nom}
          </span>
        ) : null}
      </div>
    </form>
  );
}
