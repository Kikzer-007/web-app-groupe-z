import { ChevronLeft, ChevronRight, Pencil, Plus, Receipt } from "lucide-react";
import Link from "next/link";
import {
  changerStatutHonoraireAction,
  enregistrerHonoraireAction,
} from "@/app/(app)/finances/honoraires/actions";
import { Badge } from "@/components/ui/badge";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { buttonVariants } from "@/components/ui/button";
import { Confirmation } from "@/components/ui/confirmation";
import { Fenetre } from "@/components/ui/fenetre";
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
  return (
    <form action={enregistrerHonoraireAction} className="space-y-3" aria-label={titre}>
      <CacheHonoraire retour={retour} mandatId={mandatId} honoraire={honoraire} />
      <ChampsHonoraire
        prefixe={prefixe}
        avecNumeroMandat={!mandatId && !honoraire}
        honoraire={honoraire}
        prestations={prestations}
      />
      <BoutonEnvoi libelleEnCours="Enregistrement…">
        {honoraire ? "Corriger" : "Enregistrer"}
      </BoutonEnvoi>
    </form>
  );
}

/** Champs cachés d'un honoraire : où revenir, mandat, et pour une correction l'identifiant. */
function CacheHonoraire({
  retour,
  mandatId,
  honoraire: h,
}: {
  retour: "liste" | "mandat";
  mandatId?: string;
  honoraire?: HonoraireMandat;
}) {
  return (
    <>
      <input type="hidden" name="retour" value={retour} />
      {mandatId ? <input type="hidden" name="mandatId" value={mandatId} /> : null}
      {h ? <input type="hidden" name="id" value={h.id} /> : null}
      {h ? <input type="hidden" name="statut" value={h.statut} /> : null}
    </>
  );
}

/** Champs d'un honoraire, pour la liste (formulaire) et la fiche mandat (fenêtre). */
export function ChampsHonoraire({
  prefixe,
  avecNumeroMandat = false,
  honoraire: h,
  prestations = [],
}: {
  prefixe: string;
  avecNumeroMandat?: boolean;
  honoraire?: HonoraireMandat;
  prestations?: readonly Prestation[];
}) {
  const id = (n: string) => `${prefixe}-${n}`;
  return (
    <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {avecNumeroMandat ? (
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
          placeholder="ex. 1200 ou -150"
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
  );
}

/**
 * Boutons de statut : encaissé, annulé, ou retour à facturé. L'annulation
 * passe par une confirmation (elle sort la facture des totaux).
 */
export function BoutonsStatut({
  id,
  statut,
  annee,
  retour,
  mandatId,
  libelle,
  nom,
}: {
  id: string;
  statut: StatutHonoraire;
  annee: number;
  retour: "liste" | "mandat";
  mandatId?: string;
  libelle: string;
  /** Désignation de la facture (« mandat 2026-014 »), pour la confirmation. */
  nom?: string;
}) {
  const cache = (cible: StatutHonoraire) => (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="annee" value={annee} />
      <input type="hidden" name="retour" value={retour} />
      {mandatId ? <input type="hidden" name="mandatId" value={mandatId} /> : null}
      <input type="hidden" name="statut" value={cible} />
    </>
  );
  const facture = nom ? `la facture du ${nom}` : "la facture";
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={libelle}>
      {statut === "facture" ? (
        <>
          <form action={changerStatutHonoraireAction}>
            {cache("encaisse")}
            <BoutonEnvoi size="sm" variant="outline">
              Encaissé<span className="sr-only"> : {facture}</span>
            </BoutonEnvoi>
          </form>
          <Confirmation
            declencheur={{
              libelle: "Annuler la facture…",
              libelleAccessible: nom ? `Annuler la facture du ${nom}…` : undefined,
              variante: "ghost",
              taille: "sm",
              className: "text-danger",
            }}
            titre={`Annuler ${facture} ?`}
            message="Elle reste visible, barrée, et sort des totaux. Vous pourrez la rétablir."
            action={changerStatutHonoraireAction}
            cache={cache("annule")}
            libelleConfirmer="Annuler la facture"
            libelleEnCours="Annulation…"
          />
        </>
      ) : (
        <form action={changerStatutHonoraireAction}>
          {cache("facture")}
          <BoutonEnvoi size="sm" variant="outline">
            Rétablir<span className="sr-only"> : {facture}</span>
          </BoutonEnvoi>
        </form>
      )}
    </div>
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
                          <ActionsHonoraireMandat
                            honoraire={h}
                            annee={annee}
                            mandatId={mandatId}
                            nom={nom}
                            prestations={prestations}
                          />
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
          <Fenetre
            declencheur={{ libelle: "Ajouter un honoraire", icone: <Plus aria-hidden="true" /> }}
            titre="Nouvel honoraire"
            description="Une facture ou, en négatif, une note de crédit, hors TVA."
            action={enregistrerHonoraireAction}
            cache={<CacheHonoraire retour="mandat" mandatId={mandatId} />}
            libelleValider="Enregistrer l'honoraire"
            libelleEnCours="Enregistrement…"
            large
          >
            <ChampsHonoraire prefixe="hon-nouveau" prestations={prestations} />
          </Fenetre>
        ) : (
          <p className="text-muted-foreground text-xs">
            La saisie des honoraires est réservée à la direction et au back-office.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Actions d'une facture dans l'onglet Finances du mandat (refonte UX) :
 * encaissé en un clic, annulation confirmée, correction dans une fenêtre.
 */
function ActionsHonoraireMandat({
  honoraire: h,
  annee,
  mandatId,
  nom,
  prestations,
}: {
  honoraire: HonoraireMandat;
  annee: number;
  mandatId: string;
  nom: string;
  prestations: readonly Prestation[];
}) {
  const cache = (statut: StatutHonoraire) => (
    <>
      <input type="hidden" name="id" value={h.id} />
      <input type="hidden" name="annee" value={annee} />
      <input type="hidden" name="retour" value="mandat" />
      <input type="hidden" name="mandatId" value={mandatId} />
      <input type="hidden" name="statut" value={statut} />
    </>
  );
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {h.statut === "facture" ? (
        <>
          <form action={changerStatutHonoraireAction} aria-label={`Encaisser la facture du ${nom}`}>
            {cache("encaisse")}
            <BoutonEnvoi size="sm" variant="outline">
              Encaissé<span className="sr-only"> : facture du {nom}</span>
            </BoutonEnvoi>
          </form>
          <Confirmation
            declencheur={{
              libelle: "Annuler la facture…",
              variante: "ghost",
              taille: "sm",
              className: "text-danger",
            }}
            titre={`Annuler la facture du ${nom} ?`}
            message="Elle reste visible, barrée, et sort des totaux. Vous pourrez la rétablir."
            action={changerStatutHonoraireAction}
            cache={cache("annule")}
            libelleConfirmer="Annuler la facture"
            libelleEnCours="Annulation…"
          />
        </>
      ) : (
        <form action={changerStatutHonoraireAction} aria-label={`Rétablir la facture du ${nom}`}>
          {cache("facture")}
          <BoutonEnvoi size="sm" variant="outline">
            Rétablir<span className="sr-only"> : facture du {nom}</span>
          </BoutonEnvoi>
        </form>
      )}
      <Fenetre
        declencheur={{
          libelle: `Corriger la facture du ${nom}`,
          icone: <Pencil aria-hidden="true" />,
          variante: "ghost",
          iconeSeule: true,
        }}
        titre={`Correction de la facture du ${nom}`}
        action={enregistrerHonoraireAction}
        cache={<CacheHonoraire retour="mandat" mandatId={mandatId} honoraire={h} />}
        libelleValider="Corriger"
        libelleEnCours="Enregistrement…"
        large
      >
        <ChampsHonoraire prefixe={`hon-${h.id}`} honoraire={h} prestations={prestations} />
      </Fenetre>
    </div>
  );
}
