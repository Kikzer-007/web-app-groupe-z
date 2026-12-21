import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import {
  formaterIndicateur,
  libelleEcart,
  lireFiltresCockpit,
  parametresCockpit,
  periodeN1,
  periodeVoisine,
} from "@/lib/cockpit/regles";
import { comparerDetails, synthese, type LigneSynthese } from "@/lib/crm/indicateurs";
import { chargerIndicateursCommerciaux } from "@/lib/crm/service";
import { transactionPour } from "@/lib/db";
import { LIBELLES_STATUT_OPPORTUNITE } from "@/lib/opportunites/regles";
import { aujourdhuiUtc } from "@/lib/taches/regles";

export const metadata: Metadata = { title: "Indicateurs commerciaux" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const LIBELLES_TYPES = { mois: "Mois", trimestre: "Trimestre", annee: "Année" } as const;

const formater = (v: number | null, format: LigneSynthese["format"]) =>
  format === "jours"
    ? v === null
      ? "—"
      : `${v.toLocaleString("fr-CH", { maximumFractionDigits: 1 })} j`
    : formaterIndicateur(v, format);
const formatEcart = (f: LigneSynthese["format"]) => (f === "jours" ? "nombre" : f);

/**
 * Indicateurs commerciaux (FMS lot 5, étape 5.5 ; plan § 6) : prospects,
 * conversion, offres, signatures, pertes et pipeline pondéré, sur une période
 * comparée à la même période de l'année précédente (L4-7). `crm.consulter`
 * (direction) ; la base calcule et filtre (`app_indicateurs_commerciaux`).
 */
export default async function PageIndicateursCommerciaux({ searchParams }: Props) {
  const { utilisateur } = await exiger("crm.consulter", "/indicateurs-commerciaux");
  const filtres = lireFiltresCockpit(await searchParams, aujourdhuiUtc());
  const n1 = periodeN1(filtres.periode);
  const { actuel, precedent } = await transactionPour(utilisateur.contexte, (tx) =>
    chargerIndicateursCommerciaux(tx, filtres),
  );
  const parametres = parametresCockpit({ periode: filtres.periode, entite: filtres.entite });
  const lien = (p: string) =>
    `/indicateurs-commerciaux?${new URLSearchParams({ ...parametres, p }).toString()}`;
  const lignes = synthese(actuel, precedent);
  const origines = comparerDetails(actuel.prospectsParOrigine, precedent.prospectsParOrigine);
  const pertes = comparerDetails(actuel.pertes, precedent.pertes);
  const entites = ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e));

  const tableauDetails = (
    titre: string,
    colonne: string,
    details: ReturnType<typeof comparerDetails>,
    montant: boolean,
    vide: string,
  ) => (
    <section aria-labelledby={`titre-${colonne}`} className="space-y-3">
      <h2 id={`titre-${colonne}`} className="text-lg font-medium">
        {titre}
      </h2>
      {details.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
          {vide}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5">
          <Table aria-label={titre}>
            <TableHeader>
              <TableRow className="bg-muted/60">
                <TableHead className="pl-5">{colonne}</TableHead>
                <TableHead className="text-right">{filtres.periode.libelle}</TableHead>
                <TableHead className="text-right">{n1.libelle}</TableHead>
                {montant ? <TableHead className="pr-5 text-right">Montant</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {details.map((d) => (
                <TableRow key={d.cle}>
                  <TableCell className="pl-5">{d.cle}</TableCell>
                  <TableCell className="text-right tabular-nums">{d.nombre}</TableCell>
                  <TableCell className="text-muted-foreground text-right tabular-nums">
                    {d.nombreN1}
                  </TableCell>
                  {montant ? (
                    <TableCell className="pr-5 text-right tabular-nums">
                      {formaterIndicateur(d.montant, "chf")}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("pipeline")}
    >
      <EnTeteModule
        module="pipeline"
        icone={<BarChart3 />}
        titre="Indicateurs commerciaux"
        description="Prospects, offres, signatures et pertes sur la période, comparés à la même période de l'année précédente ; le pipeline pondéré du jour."
        actions={
          <Exporter
            route="/api/indicateurs-commerciaux/export"
            parametres={parametres}
            description="Une ligne par indicateur et par détail, avec l'année précédente. L'export est journalisé."
          />
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filtres">
          <div className="space-y-1.5">
            <Label htmlFor="filtre-type">Période</Label>
            <NativeSelect id="filtre-type" name="type" defaultValue={filtres.periode.type}>
              {(["mois", "trimestre", "annee"] as const).map((t) => (
                <NativeSelectOption key={t} value={t}>
                  {LIBELLES_TYPES[t]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-entite">Entité</Label>
            <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {entites.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {ENTITES_UI[e].libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit">Afficher</Button>
        </form>
        <nav aria-label="Périodes" className="flex items-center gap-2">
          <Link
            href={lien(periodeVoisine(filtres.periode, -1).code)}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
            aria-label={`Période précédente : ${periodeVoisine(filtres.periode, -1).libelle}`}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h2 className="min-w-44 text-center font-medium">{filtres.periode.libelle}</h2>
          <Link
            href={lien(periodeVoisine(filtres.periode, 1).code)}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
            aria-label={`Période suivante : ${periodeVoisine(filtres.periode, 1).libelle}`}
          >
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Synthèse">
        {lignes.map((l) => {
          const chiffre = formater(l.valeur, l.format);
          const ecart = l.jour ? null : libelleEcart(l.valeur, l.valeurN1, formatEcart(l.format));
          return (
            <li key={l.cle} className="flex flex-col rounded-xl border bg-white p-4">
              <span className="text-muted-foreground text-sm">{l.libelle}</span>
              <span className="mt-1 text-2xl font-semibold tabular-nums">{chiffre}</span>
              <span className="text-muted-foreground mt-1 text-xs">
                {l.jour ? (
                  "Aujourd'hui"
                ) : (
                  <>
                    {n1.libelle} : {formater(l.valeurN1, l.format)}
                    {ecart ? <span className="text-foreground font-medium"> · {ecart}</span> : null}
                  </>
                )}
              </span>
              {l.aide ? <span className="text-muted-foreground mt-1 text-xs">{l.aide}</span> : null}
            </li>
          );
        })}
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        {tableauDetails(
          "Nouveaux prospects par origine",
          "Origine",
          origines,
          false,
          "Aucun nouveau prospect sur ces deux périodes.",
        )}
        {tableauDetails(
          "Motifs de perte",
          "Motif",
          pertes,
          true,
          "Aucune opportunité perdue sur ces deux périodes.",
        )}
      </div>

      <section aria-labelledby="titre-pipeline" className="space-y-3">
        <h2 id="titre-pipeline" className="text-lg font-medium">
          Pipeline ouvert (aujourd&apos;hui)
        </h2>
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5">
          <Table aria-label="Pipeline ouvert par étape">
            <TableHeader>
              <TableRow className="bg-muted/60">
                <TableHead className="pl-5">Étape</TableHead>
                <TableHead className="text-right">Opportunités</TableHead>
                <TableHead className="pr-5 text-right">Montant estimé</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {actuel.pipeline.map((p) => (
                <TableRow key={p.statut}>
                  <TableCell className="pl-5">{LIBELLES_STATUT_OPPORTUNITE[p.statut]}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.nombre}</TableCell>
                  <TableCell className="pr-5 text-right tabular-nums">
                    {formaterIndicateur(p.montant, "chf")}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="pl-5 font-medium">Pondéré</TableCell>
                <TableCell />
                <TableCell className="pr-5 text-right font-semibold tabular-nums">
                  {formaterIndicateur(actuel.pipelinePondere, "chf")}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>
    </section>
  );
}
