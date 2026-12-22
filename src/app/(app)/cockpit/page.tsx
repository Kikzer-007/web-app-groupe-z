import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, LayoutDashboard } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { requireUser } from "@/lib/authz";
import {
  ACTIONS,
  derives,
  formaterIndicateur,
  LIBELLES_GROUPES,
  libelleEcart,
  lireFiltresCockpit,
  parametresCockpit,
  periodeClose,
  periodeN1,
  periodeVoisine,
  TUILES,
  type ContexteTuile,
  type GroupeTuile,
  type Tuile,
} from "@/lib/cockpit/regles";
import { chargerCockpit } from "@/lib/cockpit/service";
import { transactionPour } from "@/lib/db";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Cockpit" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const ORDRE_GROUPES: readonly GroupeTuile[] = [
  "finances",
  "operations",
  "qualite",
  "commercial",
  "capacite",
  "portefeuille",
];
const LIBELLES_TYPES = { mois: "Mois", trimestre: "Trimestre", annee: "Année" } as const;

/**
 * Cockpit (FMS lot 4, étape 4.2 ; plan § 6) : tuiles Finances, Opérations,
 * Qualité et Commercial (lot 5, étape 5.5), Capacité et Portefeuille sur une période (mois, trimestre, année),
 * comparées à la même période de l'année précédente (L4-7), et ce qui attend
 * une décision de la direction. Direction (`cockpit.consulter`) ; un
 * responsable d'équipe y voit les opérations et la capacité de ses équipes
 * (L4-3). La base calcule et filtre (`app_indicateurs_cockpit`).
 */
export default async function PageCockpit({ searchParams }: Props) {
  const utilisateur = await requireUser();
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresCockpit(await searchParams, aujourdhui);
  const cockpit = await transactionPour(utilisateur.contexte, (tx) =>
    chargerCockpit(tx, utilisateur, filtres, aujourdhui),
  );
  if (!cockpit) redirect("/acces-refuse?permission=cockpit.consulter");
  const direction = cockpit.portee.mode === "groupe";
  const n1 = periodeN1(filtres.periode);
  const actuel: ContexteTuile = {
    totaux: cockpit.totaux,
    derives: derives(cockpit.totaux, periodeClose(filtres.periode, aujourdhui)),
    enSurcharge: cockpit.enSurcharge,
    sousOccupees: cockpit.sousOccupees,
  };
  const precedent: ContexteTuile = {
    totaux: cockpit.totauxN1,
    derives: derives(cockpit.totauxN1, periodeClose(n1, aujourdhui)),
    enSurcharge: 0,
    sousOccupees: 0,
  };
  const lien = (remplacer: Parameters<typeof parametresCockpit>[1]) =>
    `/cockpit?${new URLSearchParams(parametresCockpit(filtres, remplacer)).toString()}`;
  const visibles = (g: GroupeTuile) =>
    TUILES.filter((t) => t.groupe === g && t.valeur(actuel) !== undefined);
  const actions = ACTIONS.flatMap((a) => {
    const n = cockpit.totaux[a.cle];
    return n ? [{ ...a, n }] : [];
  });
  const equipeMode = !direction || Boolean(filtres.equipe);
  const cible = cockpit.seuils.cibleProductif;

  const tuile = (t: Tuile) => {
    const v = t.valeur(actuel) ?? null;
    const avant = t.periode ? (t.valeur(precedent) ?? null) : null;
    const ecart = t.periode ? libelleEcart(v, avant, t.format) : null;
    const chiffre = formaterIndicateur(v, t.format);
    const href = t.lien?.(filtres, equipeMode);
    return (
      <li key={t.cle} className="flex flex-col rounded-xl border bg-white p-4">
        <span className="text-muted-foreground text-sm">{t.libelle}</span>
        {href ? (
          <Link
            href={href}
            className="mt-1 text-2xl font-semibold tabular-nums hover:underline"
            aria-label={`${t.libelle} : ${chiffre}, ouvrir la liste`}
          >
            {chiffre}
          </Link>
        ) : (
          <span className="mt-1 text-2xl font-semibold tabular-nums">{chiffre}</span>
        )}
        <span className="text-muted-foreground mt-1 text-xs">
          {t.periode ? (
            <>
              {n1.libelle} : {formaterIndicateur(avant, t.format)}
              {ecart ? <span className="text-foreground font-medium"> · {ecart}</span> : null}
            </>
          ) : (
            "Aujourd'hui"
          )}
          {t.cle === "productif" ? ` · cible ${Math.round(cible * 100)} %` : null}
        </span>
        {t.aide ? <span className="text-muted-foreground mt-1 text-xs">{t.aide}</span> : null}
      </li>
    );
  };

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("gestion")}
    >
      <EnTeteModule
        module="gestion"
        icone={<LayoutDashboard />}
        titre="Cockpit"
        description={
          direction
            ? "Les chiffres du groupe sur la période, comparés à la même période de l'année précédente. Chaque chiffre ouvre la liste qui le compose."
            : "Les opérations et la capacité de votre équipe, sur la période et comparées à l'année précédente."
        }
        actions={
          direction ? (
            <Exporter
              route="/api/cockpit/export"
              parametres={parametresCockpit(filtres)}
              description="Une ligne par indicateur, avec l'année précédente. L'export est journalisé."
            />
          ) : null
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          method="get"
          className="flex flex-wrap items-end gap-3"
          aria-label="Filtres du cockpit"
        >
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
          {direction ? (
            <div className="space-y-1.5">
              <Label htmlFor="filtre-entite">Entité</Label>
              <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
                <NativeSelectOption value="">Toutes</NativeSelectOption>
                {ORDRE_ENTITES.map((e) => (
                  <NativeSelectOption key={e} value={e}>
                    {ENTITES_UI[e].libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          {direction || cockpit.portee.equipes.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="filtre-equipe">Équipe</Label>
              <NativeSelect id="filtre-equipe" name="equipe" defaultValue={filtres.equipe ?? ""}>
                <NativeSelectOption value="">
                  {direction ? "Toutes" : "Mes équipes"}
                </NativeSelectOption>
                {cockpit.portee.equipes.map((e) => (
                  <NativeSelectOption key={e.id} value={e.id}>
                    {e.libelle} ({ENTITES_UI[e.entite as keyof typeof ENTITES_UI].libelle})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          <Button type="submit">Afficher</Button>
        </form>
        <nav aria-label="Périodes" className="flex items-center gap-2">
          <Link
            href={lien({ p: periodeVoisine(filtres.periode, -1).code })}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
            aria-label={`Période précédente : ${periodeVoisine(filtres.periode, -1).libelle}`}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h2 className="min-w-44 text-center font-medium">{filtres.periode.libelle}</h2>
          <Link
            href={lien({ p: periodeVoisine(filtres.periode, 1).code })}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
            aria-label={`Période suivante : ${periodeVoisine(filtres.periode, 1).libelle}`}
          >
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
      </div>
      {cockpit.equipe ? (
        <p className="text-sm">
          Équipe : <strong>{cockpit.equipe.libelle}</strong>
        </p>
      ) : null}

      {direction && actions.length > 0 ? (
        <section
          aria-labelledby="titre-actions"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          <h2 id="titre-actions" className="font-medium">
            À décider
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {actions.map((a) => (
              <li key={a.cle}>
                <Link href={a.lien} className="inline-flex items-center gap-1.5 hover:underline">
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                  {a.libelle(a.n)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {ORDRE_GROUPES.map((g) => {
        const liste = visibles(g);
        if (liste.length === 0) return null;
        return (
          <section key={g} aria-labelledby={`titre-${g}`} className="space-y-3">
            <h2 id={`titre-${g}`} className="text-lg font-medium">
              {LIBELLES_GROUPES[g]}
            </h2>
            <ul className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4")}>{liste.map(tuile)}</ul>
          </section>
        );
      })}
      <p className="text-muted-foreground text-xs">
        Période close : seules les heures validées comptent. Période en cours : les heures en
        attente de validation comptent aussi. Les chiffres « Aujourd&apos;hui » sont l&apos;état du
        jour, sans comparaison.
      </p>
    </section>
  );
}
