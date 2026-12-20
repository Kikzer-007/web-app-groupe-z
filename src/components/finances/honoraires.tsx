import { ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import Link from "next/link";
import {
  changerStatutHonoraireAction,
  enregistrerHonoraireAction,
} from "@/app/(app)/finances/honoraires/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formaterDate, formaterMontant } from "@/lib/format";
import {
  LIBELLES_STATUT_HONORAIRE,
  totalHonoraires,
  type StatutHonoraire,
} from "@/lib/finances/regles";
import type { HonoraireMandat } from "@/lib/finances/service";
import { cn } from "@/lib/utils";

export const chf = (v: { toString(): string } | number | null | undefined) =>
  v === null || v === undefined ? "—" : formaterMontant(Number(v.toString()), { devise: true });

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export function periode(h: { periodeDu: Date | null; periodeAu: Date | null }): string {
  if (!h.periodeDu && !h.periodeAu) return "";
  return `${h.periodeDu ? formaterDate(h.periodeDu) : "…"} – ${h.periodeAu ? formaterDate(h.periodeAu) : "…"}`;
}

export function PastilleStatut({ statut }: { statut: StatutHonoraire }) {
  return (
    <Badge
      variant={
        statut === "annule" ? "destructive" : statut === "encaisse" ? "secondary" : "outline"
      }
    >
      {LIBELLES_STATUT_HONORAIRE[statut]}
    </Badge>
  );
}

type Prestation = { id: string; libelle: string };

/**
 * Saisie ou correction d'un honoraire. Sans `mandatId` (liste), le mandat se
 * donne par son numéro. `retour` dit où revenir après l'enregistrement.
 */
export function FormulaireHonoraire({
  prefixe,
  retour,
  mandatId,
  honoraire,
  prestations = [],
  titre,
}: {
  prefixe: string;
  retour: "liste" | "mandat";
  mandatId?: string;
  honoraire?: HonoraireMandat;
  prestations?: readonly Prestation[];
  titre: string;
}) {
  const h = honoraire;
  const id = (n: string) => `${prefixe}-${n}`;
  return (
    <form action={enregistrerHonoraireAction} className="space-y-3" aria-label={titre}>
      <input type="hidden" name="retour" value={retour} />
      {mandatId ? <input type="hidden" name="mandatId" value={mandatId} /> : null}
      {h ? <input type="hidden" name="id" value={h.id} /> : null}
      {h ? <input type="hidden" name="statut" value={h.statut} /> : null}
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {!mandatId && !h ? (
          <div className="space-y-1.5">
            <Label htmlFor={id("mandat")}>N° de mandat</Label>
            <Input id={id("mandat")} name="mandatNumero" placeholder="M-000123" required />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor={id("date")}>Date de facture</Label>
          <Input
            id={id("date")}
            name="dateFacture"
            type="date"
            required
            defaultValue={iso(h?.dateFacture ?? null)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("montant")}>Montant HT (CHF)</Label>
          <Input
            id={id("montant")}
            name="montant"
            inputMode="decimal"
            required
            placeholder="1200 ou -150"
            defaultValue={h ? h.montant.toString() : undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("numero")}>N° de facture</Label>
          <Input
            id={id("numero")}
            name="numeroFacture"
            maxLength={60}
            defaultValue={h?.numeroFacture ?? undefined}
          />
        </div>
        {prestations.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor={id("prestation")}>Prestation</Label>
            <NativeSelect
              id={id("prestation")}
              name="prestationId"
              defaultValue={h?.prestation?.id ?? ""}
              className="w-full"
            >
              <NativeSelectOption value="">Tout le mandat</NativeSelectOption>
              {prestations.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor={id("du")}>Période du</Label>
          <Input
            id={id("du")}
            name="periodeDu"
            type="date"
            defaultValue={iso(h?.periodeDu ?? null)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("au")}>Période au</Label>
          <Input
            id={id("au")}
            name="periodeAu"
            type="date"
            defaultValue={iso(h?.periodeAu ?? null)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={id("remarque")}>Remarque</Label>
          <Input
            id={id("remarque")}
            name="remarque"
            maxLength={500}
            defaultValue={h?.remarque ?? undefined}
          />
        </div>
      </div>
      <Button type="submit">{h ? "Corriger" : "Enregistrer"}</Button>
    </form>
  );
}

/** Boutons de statut : encaissé, annulé, ou retour à facturé. */
export function BoutonsStatut({
  id,
  statut,
  annee,
  retour,
  mandatId,
  libelle,
}: {
  id: string;
  statut: StatutHonoraire;
  annee: number;
  retour: "liste" | "mandat";
  mandatId?: string;
  libelle: string;
}) {
  const cibles: { statut: StatutHonoraire; texte: string }[] =
    statut === "facture"
      ? [
          { statut: "encaisse", texte: "Encaissé" },
          { statut: "annule", texte: "Annuler" },
        ]
      : [{ statut: "facture", texte: "Rétablir" }];
  return (
    <form action={changerStatutHonoraireAction} className="flex gap-1" aria-label={libelle}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="annee" value={annee} />
      <input type="hidden" name="retour" value={retour} />
      {mandatId ? <input type="hidden" name="mandatId" value={mandatId} /> : null}
      {cibles.map((c) => (
        <Button
          key={c.statut}
          type="submit"
          name="statut"
          value={c.statut}
          size="sm"
          variant={c.statut === "annule" ? "ghost" : "outline"}
          className={c.statut === "annule" ? "text-danger" : undefined}
        >
          {c.texte}
        </Button>
      ))}
    </form>
  );
}

/**
 * Onglet Finances de la fiche mandat, partie honoraires (FMS lot 3, étape
 * 3.1 ; § 5.3). Les factures de l'année (date de facture), une note de
 * crédit en négatif, les annulées barrées et hors total.
 */
export function HonorairesMandat({
  mandatId,
  annee,
  honoraires,
  prestations,
  peutSaisir,
  navigationAnnee = false,
}: {
  mandatId: string;
  annee: number;
  honoraires: readonly HonoraireMandat[];
  prestations: readonly Prestation[];
  peutSaisir: boolean;
  /** Sans la carte du budget (back-office), la navigation entre années est ici. */
  navigationAnnee?: boolean;
}) {
  const lienAnnee = (a: number) => `/mandats/${mandatId}?onglet=finances&annee=${a}`;
  const total = totalHonoraires(honoraires);
  const encaisse = totalHonoraires(honoraires.filter((h) => h.statut === "encaisse"));
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Receipt aria-hidden="true" className="size-4" />
            Honoraires facturés {annee}
          </CardTitle>
          <CardDescription>
            Factures et notes de crédit hors TVA, par date de facture. La facture elle-même reste
            dans le logiciel de facturation.
          </CardDescription>
        </div>
        {navigationAnnee ? (
          <nav aria-label="Année des honoraires" className="flex items-center gap-1">
            <Link
              href={lienAnnee(annee - 1)}
              className={buttonVariants({ variant: "ghost", size: "icon" })}
              aria-label={`Honoraires ${annee - 1}`}
            >
              <ChevronLeft aria-hidden="true" />
            </Link>
            <span className="min-w-12 text-center text-sm font-medium tabular-nums">{annee}</span>
            <Link
              href={lienAnnee(annee + 1)}
              className={buttonVariants({ variant: "ghost", size: "icon" })}
              aria-label={`Honoraires ${annee + 1}`}
            >
              <ChevronRight aria-hidden="true" />
            </Link>
          </nav>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["Facturé", honoraires.length ? chf(total) : "—"],
            ["Dont encaissé", honoraires.length ? chf(encaisse) : "—"],
            ["Factures", String(honoraires.filter((h) => h.statut !== "annule").length)],
          ].map(([t, v]) => (
            <div key={t} className="bg-muted/40 rounded-lg px-3 py-2">
              <dt className="text-muted-foreground text-xs">{t}</dt>
              <dd className="text-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>

        {honoraires.length === 0 ? (
          <p className="text-muted-foreground">Aucun honoraire facturé en {annee}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem]">
              <caption className="sr-only">Honoraires facturés {annee}</caption>
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th scope="col" className="py-1 pr-2 font-medium">
                    Date
                  </th>
                  <th scope="col" className="px-2 py-1 font-medium">
                    N° de facture
                  </th>
                  <th scope="col" className="px-2 py-1 font-medium">
                    Prestation
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Montant HT
                  </th>
                  <th scope="col" className="px-2 py-1 font-medium">
                    Statut
                  </th>
                  {peutSaisir ? (
                    <th scope="col" className="py-1 pl-2 font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {honoraires.map((h) => {
                  const nom = `${formaterDate(h.dateFacture)}${h.numeroFacture ? `, ${h.numeroFacture}` : ""}`;
                  return (
                    <tr key={h.id} className="border-t align-top">
                      <td className="py-2 pr-2 tabular-nums">
                        <span className={cn(h.statut === "annule" && "line-through")}>
                          {formaterDate(h.dateFacture)}
                        </span>
                        {periode(h) ? (
                          <span className="text-muted-foreground block text-xs">{periode(h)}</span>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">{h.numeroFacture ?? "—"}</td>
                      <td className="px-2 py-2">{h.prestation?.libelle ?? "Tout le mandat"}</td>
                      <td
                        className={cn(
                          "px-2 py-2 text-right whitespace-nowrap tabular-nums",
                          h.statut === "annule" && "text-muted-foreground line-through",
                        )}
                      >
                        {chf(h.montant)}
                      </td>
                      <td className="px-2 py-2">
                        <PastilleStatut statut={h.statut} />
                      </td>
                      {peutSaisir ? (
                        <td className="py-2 pl-2">
                          <BoutonsStatut
                            id={h.id}
                            statut={h.statut}
                            annee={annee}
                            retour="mandat"
                            mandatId={mandatId}
                            libelle={`Statut de la facture du ${nom}`}
                          />
                          <details className="mt-2">
                            <summary className="text-primary cursor-pointer text-xs">
                              Corriger
                            </summary>
                            <div className="mt-2 rounded-lg border p-3">
                              <FormulaireHonoraire
                                prefixe={`hon-${h.id}`}
                                retour="mandat"
                                mandatId={mandatId}
                                honoraire={h}
                                prestations={prestations}
                                titre={`Correction de la facture du ${nom}`}
                              />
                            </div>
                          </details>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {peutSaisir ? (
          <div className="rounded-lg border border-dashed p-4">
            <h3 className="mb-3 font-medium" id="titre-ajout-honoraire">
              Ajouter un honoraire
            </h3>
            <FormulaireHonoraire
              prefixe="hon-nouveau"
              retour="mandat"
              mandatId={mandatId}
              prestations={prestations}
              titre="Nouvel honoraire"
            />
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            La saisie des honoraires est réservée à la direction et au back-office.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
