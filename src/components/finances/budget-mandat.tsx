import { ChevronLeft, ChevronRight, Copy, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import {
  copierBudgetAction,
  enregistrerLigneBudgetAction,
  supprimerLigneBudgetAction,
} from "@/app/(app)/mandats/[id]/actions-finances";
import { buttonVariants } from "@/components/ui/button";
import { Confirmation } from "@/components/ui/confirmation";
import { Fenetre } from "@/components/ui/fenetre";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ModeFacturation } from "@/generated/prisma/enums";
import { formaterMontant } from "@/lib/format";
import { heuresEnTexte, tarifRetenu, totalBudget } from "@/lib/finances/regles";
import type { BudgetMandat as Budget } from "@/lib/finances/service";

const chf = (v: { toString(): string } | number | null | undefined) =>
  v === null || v === undefined ? "—" : formaterMontant(Number(v.toString()), { devise: true });

/** Mêmes formes que `lireHeures` et `lireMontant` (le serveur reste juge). */
const MOTIF_HEURES = "[0-9'’ ]{1,7}([.,][0-9]{1,2}|:[0-5][0-9])? ?[hH]?";
const MOTIF_MONTANT = "(CHF|chf)? ?[0-9'’ ]{1,16}([.,][0-9]{1,2})?";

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
            {peutGerer ? " Ajoutez une ligne, ou reprenez celui d'une autre année." : null}
          </p>
        ) : (
          <TableauLignes
            lignes={budget.lignes}
            mandatId={mandatId}
            annee={annee}
            peutGerer={peutGerer}
          />
        )}

        {peutGerer ? (
          <div className="flex flex-wrap gap-2">
            {disponibles.length > 0 || !prises.has(null) ? (
              <Fenetre
                declencheur={{
                  libelle: "Ajouter une ligne",
                  icone: <Plus aria-hidden="true" />,
                }}
                titre={`Ajouter une ligne au budget ${annee}`}
                description="Indiquez les heures, les honoraires prévus, ou les deux."
                action={enregistrerLigneBudgetAction}
                cache={
                  <>
                    <input type="hidden" name="mandatId" value={mandatId} />
                    <input type="hidden" name="annee" value={annee} />
                  </>
                }
                libelleValider="Ajouter la ligne"
                libelleEnCours="Ajout…"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="budget-prestation">Prestation</Label>
                  <NativeSelect
                    id="budget-prestation"
                    name="prestationId"
                    className="w-full"
                    required={prises.has(null)}
                    defaultValue=""
                  >
                    {!prises.has(null) ? (
                      <NativeSelectOption value="">Tout le mandat</NativeSelectOption>
                    ) : (
                      <NativeSelectOption value="" disabled>
                        Choisir…
                      </NativeSelectOption>
                    )}
                    {disponibles.map((p) => (
                      <NativeSelectOption key={p.id} value={p.id}>
                        {p.libelle}
                        {p.tarifHoraireVente ? ` (${chf(p.tarifHoraireVente)}/h)` : ""}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <ChampsLigne prefixe="budget" />
              </Fenetre>
            ) : null}
            {autresAnnees.length > 0 ? (
              <Fenetre
                declencheur={{
                  libelle: "Reprendre un budget…",
                  icone: <Copy aria-hidden="true" />,
                }}
                titre={`Reprendre un budget pour ${annee}`}
                description={`Seules les lignes absentes de ${annee} sont reprises ; les autres restent telles quelles.`}
                action={copierBudgetAction}
                cache={
                  <>
                    <input type="hidden" name="mandatId" value={mandatId} />
                    <input type="hidden" name="vers" value={annee} />
                  </>
                }
                libelleValider={`Reprendre pour ${annee}`}
                libelleEnCours="Reprise…"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="budget-copie">Reprendre le budget de</Label>
                  <NativeSelect
                    id="budget-copie"
                    name="de"
                    defaultValue={String(autresAnnees[0])}
                    className="w-full"
                  >
                    {autresAnnees.map((a) => (
                      <NativeSelectOption key={a} value={String(a)}>
                        {a}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </Fenetre>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

type Ligne = Budget["lignes"][number];

const libelleLigne = (l: Ligne) => l.prestation?.libelle ?? "Tout le mandat";

/** Champs d'une ligne (ajout ou modification), valeurs de la ligne s'il y en a une. */
function ChampsLigne({ prefixe, ligne }: { prefixe: string; ligne?: Ligne }) {
  const id = (champ: string) => `${prefixe}-${champ}`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={id("heures")}>Heures</Label>
          <Input
            id={id("heures")}
            name="heures"
            inputMode="decimal"
            pattern={MOTIF_HEURES}
            title="Heures au quart d'heure, par exemple 40, 12,5 ou 12:30."
            placeholder="ex. 40"
            defaultValue={ligne ? heuresEnTexte(ligne.minutes) : undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("montant")}>Honoraires prévus (CHF)</Label>
          <Input
            id={id("montant")}
            name="montant"
            inputMode="decimal"
            pattern={MOTIF_MONTANT}
            title="Honoraires prévus en CHF, par exemple 6000 ou 6'000.50."
            placeholder="ex. 6000"
            defaultValue={ligne?.montant?.toString() ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("tarif")}>Tarif horaire (CHF)</Label>
          <Input
            id={id("tarif")}
            name="tarifHoraire"
            inputMode="decimal"
            pattern={MOTIF_MONTANT}
            title="Tarif horaire en CHF, par exemple 150 ou 162.50."
            aria-describedby={id("aide-tarif")}
            defaultValue={ligne?.tarifHoraire?.toString() ?? undefined}
            placeholder={
              ligne?.prestation?.tarifHoraireVente
                ? `${ligne.prestation.tarifHoraireVente.toString()} (prestation)`
                : "ex. 150"
            }
          />
        </div>
      </div>
      <p id={id("aide-tarif")} className="text-muted-foreground text-xs">
        Le tarif horaire est facultatif : sans lui, les heures de l&apos;année sont valorisées au
        tarif de la prestation.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={id("remarque")}>Remarque</Label>
        <Input
          id={id("remarque")}
          name="remarque"
          maxLength={500}
          defaultValue={ligne?.remarque ?? undefined}
        />
      </div>
    </>
  );
}

function TableauLignes({
  lignes,
  mandatId,
  annee,
  peutGerer,
}: {
  lignes: Ligne[];
  mandatId: string;
  annee: number;
  peutGerer: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem]">
        <caption className="sr-only">Lignes du budget {annee}</caption>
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
            {peutGerer ? (
              <th scope="col" className="py-1.5 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => {
            const tarif = tarifRetenu(l, l.prestation);
            const libelle = libelleLigne(l);
            return (
              <tr key={l.id} className="border-t align-top">
                <th scope="row" className="py-1.5 text-left font-normal [overflow-wrap:anywhere]">
                  {libelle}
                  {peutGerer && l.modifiePar ? (
                    <span className="text-muted-foreground block text-xs">
                      Modifiée par {l.modifiePar.prenom} {l.modifiePar.nom}
                    </span>
                  ) : null}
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
                <td className="text-muted-foreground max-w-xs py-1.5 pl-4 [overflow-wrap:anywhere]">
                  {l.remarque ?? "—"}
                </td>
                {peutGerer ? (
                  <td className="py-1 pl-2">
                    <div className="flex justify-end gap-1">
                      <Fenetre
                        declencheur={{
                          libelle: `Modifier la ligne : ${libelle}`,
                          icone: <Pencil aria-hidden="true" />,
                          variante: "ghost",
                          iconeSeule: true,
                        }}
                        titre={`Budget ${annee} : ${libelle}`}
                        action={enregistrerLigneBudgetAction}
                        cache={
                          <>
                            <input type="hidden" name="id" value={l.id} />
                            <input type="hidden" name="mandatId" value={mandatId} />
                            <input type="hidden" name="annee" value={annee} />
                            <input
                              type="hidden"
                              name="prestationId"
                              value={l.prestation?.id ?? ""}
                            />
                          </>
                        }
                        libelleValider="Enregistrer la ligne"
                        libelleEnCours="Enregistrement…"
                      >
                        <ChampsLigne prefixe={`budget-${l.id}`} ligne={l} />
                      </Fenetre>
                      <Confirmation
                        declencheur={{
                          libelle: `Supprimer la ligne : ${libelle}`,
                          icone: <Trash2 aria-hidden="true" />,
                          variante: "ghost",
                          iconeSeule: true,
                        }}
                        titre="Supprimer cette ligne du budget ?"
                        message={`La ligne « ${libelle} » du budget ${annee} (heures et honoraires prévus) sera supprimée. Les heures saisies et les honoraires facturés ne changent pas.`}
                        action={supprimerLigneBudgetAction}
                        cache={
                          <>
                            <input type="hidden" name="id" value={l.id} />
                            <input type="hidden" name="mandatId" value={mandatId} />
                            <input type="hidden" name="annee" value={annee} />
                          </>
                        }
                        libelleConfirmer="Supprimer la ligne"
                        libelleEnCours="Suppression…"
                      />
                    </div>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
