import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { StatutMandat } from "@/generated/prisma/enums";
import { exiger } from "@/lib/authz";
import { OngletsMandats } from "@/components/mandats/onglets-mandats";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  aCompleter,
  filtreMandats,
  LIBELLES_A_COMPLETER,
  lireFiltres,
  PAR_PAGE_MANDATS,
  parametresFiltres,
  type FiltresPortefeuille,
} from "@/lib/mandats/portefeuille";
import {
  LIBELLES_MODE_FACTURATION,
  LIBELLES_REALISE_PAR,
  LIBELLES_STATUT_MANDAT,
  MOIS,
} from "@/lib/mandats/regles";
import { chargerPortefeuille, collaborateursEntite } from "@/lib/mandats/service";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Mandats" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const VARIANTE_STATUT: Record<StatutMandat, "default" | "secondary" | "outline" | "destructive"> = {
  en_preparation: "outline",
  actif: "default",
  suspendu: "secondary",
  en_resiliation: "destructive",
  termine: "outline",
};

function Filtre({
  id,
  libelle,
  children,
}: {
  id: string;
  libelle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{libelle}</Label>
      {children}
    </div>
  );
}

function Liste({
  id,
  name,
  valeur,
  options,
  tous = "Tous",
}: {
  id: string;
  name: string;
  valeur: string | number | undefined;
  options: readonly (readonly [string, string])[];
  tous?: string;
}) {
  return (
    <NativeSelect id={id} name={name} defaultValue={valeur?.toString() ?? ""} className="w-full">
      <NativeSelectOption value="">{tous}</NativeSelectOption>
      {options.map(([code, libelle]) => (
        <NativeSelectOption key={code} value={code}>
          {libelle}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/**
 * Portefeuille des mandats (FMS lot 1, étape 1.5, écran 1). « Mes mandats »
 * par défaut ; la base limite au périmètre « mandats » de l'utilisateur.
 */
export default async function PagePortefeuille({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("mandat.consulter", "/mandats");
  const filtres = lireFiltres(await searchParams);
  const entite = await db.entite.findUniqueOrThrow({
    where: { code: "fiduciaire" },
    select: { id: true },
  });
  const [{ total, lignes, pages }, collaborateurs, equipes, prestations, cantons] =
    await Promise.all([
      chargerPortefeuille(
        db,
        filtreMandats(filtres, utilisateur.id),
        filtres.page,
        PAR_PAGE_MANDATS,
      ),
      collaborateursEntite(db, entite.id),
      db.equipe.findMany({
        where: { entiteId: entite.id, actif: true },
        orderBy: { libelle: "asc" },
        select: { id: true, libelle: true },
      }),
      db.prestation.findMany({
        where: { entiteId: entite.id },
        orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
        select: { id: true, libelle: true },
      }),
      db.canton.findMany({ orderBy: { code: "asc" }, select: { code: true, libelle: true } }),
    ]);
  const personnes = collaborateurs.map((c) => [c.id, `${c.nom} ${c.prenom}`] as const);
  const page = Math.min(filtres.page, pages);
  const url = (remplacer: Partial<Record<keyof FiltresPortefeuille, string | number>>) => {
    const p = parametresFiltres(filtres, remplacer).toString();
    return p ? `/mandats?${p}` : "/mandats";
  };
  const exporter = parametresFiltres(filtres, { page: undefined }).toString();

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="titre" className="text-2xl font-semibold">
            Mandats
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Portefeuille des mandats fiduciaires. Un mandat se crée depuis l&apos;onglet Fiduciaire
            de la fiche client.
          </p>
        </div>
        <a
          href={`/api/mandats/export${exporter ? `?${exporter}` : ""}`}
          className={buttonVariants({ variant: "outline" })}
        >
          <Download aria-hidden="true" />
          Exporter (CSV)
        </a>
      </div>
      <OngletsMandats courant="portefeuille" />

      <nav aria-label="Vue" className="border-border border-b">
        <ul className="-mb-px flex gap-1">
          {(
            [
              ["mes", "Mes mandats"],
              ["tous", "Tous les mandats"],
            ] as const
          ).map(([vue, libelle]) => (
            <li key={vue}>
              <Link
                href={url({ vue, page: 1 })}
                aria-current={filtres.vue === vue ? "page" : undefined}
                className={cn(
                  "inline-block rounded-t-md border-b-2 border-transparent px-3 py-2 text-sm font-medium",
                  "hover:bg-muted focus-visible:bg-muted",
                  filtres.vue === vue && "border-b-fiduciaire text-fiduciaire",
                )}
              >
                {libelle}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form
        method="get"
        action="/mandats"
        role="search"
        aria-label="Filtrer les mandats"
        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <input type="hidden" name="vue" value={filtres.vue} />
        <Filtre id="q" libelle="Client ou numéro">
          <Input id="q" name="q" type="search" defaultValue={filtres.q ?? ""} />
        </Filtre>
        <Filtre id="statut" libelle="Statut">
          <NativeSelect id="statut" name="statut" defaultValue={filtres.statut} className="w-full">
            <NativeSelectOption value="en_cours">Non terminés</NativeSelectOption>
            <NativeSelectOption value="tous">Tous</NativeSelectOption>
            {Object.entries(LIBELLES_STATUT_MANDAT).map(([code, libelle]) => (
              <NativeSelectOption key={code} value={code}>
                {libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Filtre>
        <Filtre id="responsable" libelle="Responsable">
          <Liste
            id="responsable"
            name="responsable"
            valeur={filtres.responsable}
            options={personnes}
          />
        </Filtre>
        <Filtre id="membre" libelle="Membre de l'équipe">
          <Liste id="membre" name="membre" valeur={filtres.membre} options={personnes} />
        </Filtre>
        <Filtre id="equipe" libelle="Équipe">
          <Liste
            id="equipe"
            name="equipe"
            valeur={filtres.equipe}
            options={equipes.map((e) => [e.id, e.libelle] as const)}
            tous="Toutes"
          />
        </Filtre>
        <Filtre id="prestation" libelle="Prestation">
          <Liste
            id="prestation"
            name="prestation"
            valeur={filtres.prestation}
            options={prestations.map((p) => [p.id, p.libelle] as const)}
            tous="Toutes"
          />
        </Filtre>
        <Filtre id="realisePar" libelle="Réalisée par">
          <Liste
            id="realisePar"
            name="realisePar"
            valeur={filtres.realisePar}
            options={Object.entries(LIBELLES_REALISE_PAR)}
            tous="Indifférent"
          />
        </Filtre>
        <Filtre id="canton" libelle="Canton">
          <Liste
            id="canton"
            name="canton"
            valeur={filtres.canton}
            options={cantons.map((c) => [c.code, `${c.code} – ${c.libelle}`] as const)}
          />
        </Filtre>
        <Filtre id="facturation" libelle="Facturation">
          <Liste
            id="facturation"
            name="facturation"
            valeur={filtres.facturation}
            options={Object.entries(LIBELLES_MODE_FACTURATION)}
          />
        </Filtre>
        <Filtre id="exercice" libelle="Début d'exercice">
          <Liste
            id="exercice"
            name="exercice"
            valeur={filtres.exercice}
            options={MOIS.map((m, i) => [String(i + 1), m] as const)}
          />
        </Filtre>
        <div className="flex items-center gap-2 self-center">
          <input
            id="incomplets"
            name="incomplets"
            type="checkbox"
            value="1"
            defaultChecked={filtres.incomplets === "1"}
            className="size-4"
          />
          <Label htmlFor="incomplets">À compléter seulement</Label>
        </div>
        <div className="flex gap-2">
          <Button type="submit">Filtrer</Button>
          <Link
            href={filtres.vue === "tous" ? "/mandats?vue=tous" : "/mandats"}
            className={buttonVariants({ variant: "ghost" })}
          >
            Effacer
          </Link>
        </div>
      </form>

      {lignes.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {filtres.vue === "mes"
            ? "Aucun mandat dont vous êtes membre ne correspond. Essayez « Tous les mandats »."
            : "Aucun mandat ne correspond."}
        </p>
      ) : (
        <Table aria-label="Portefeuille des mandats" className="[&_td]:whitespace-normal">
          <TableHeader>
            <TableRow>
              <TableHead>Numéro</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Responsable</TableHead>
              <TableHead>Nous nous occupons de</TableHead>
              <TableHead>Canton</TableHead>
              <TableHead>Début</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lignes.map((m) => {
              const responsable = m.membres.find((e) => e.role === "responsable");
              return (
                <TableRow key={m.id}>
                  <TableCell className="font-mono text-xs">
                    <Link href={`/mandats/${m.id}`} className="whitespace-nowrap underline">
                      {m.numero}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/clients/${m.client.id}?onglet=fiduciaire`}
                      className="hover:underline"
                    >
                      {m.client.nom}
                    </Link>
                    <span className="text-muted-foreground block font-mono text-xs">
                      {m.client.numeroGroupe}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={VARIANTE_STATUT[m.statut]}>
                      {LIBELLES_STATUT_MANDAT[m.statut]}
                    </Badge>
                    {aCompleter(m).length > 0 ? (
                      <span className="mt-1 block text-xs text-amber-800">
                        À compléter :{" "}
                        {aCompleter(m)
                          .map((i) => LIBELLES_A_COMPLETER[i])
                          .join(", ")}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {responsable ? nomCollaborateur(responsable.utilisateur) : "—"}
                  </TableCell>
                  <TableCell>
                    <ul className="flex flex-wrap gap-1" aria-label={`Prestations de ${m.numero}`}>
                      {m.prestations.map((p) => (
                        <li key={p.prestation.code}>
                          <Badge
                            variant={p.realisePar === "nous" ? "secondary" : "outline"}
                            className={
                              p.realisePar === "nous" ? undefined : "text-muted-foreground"
                            }
                          >
                            {p.prestation.libelle}
                            {p.realisePar === "nous" ? null : (
                              <span className="sr-only">
                                {` (${LIBELLES_REALISE_PAR[p.realisePar].toLowerCase()})`}
                              </span>
                            )}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                  <TableCell>{m.client.canton ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {m.debut ? formaterDate(m.debut) : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <nav
        aria-label="Pagination"
        className="flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        <p className="text-muted-foreground" aria-live="polite">
          {total === 0
            ? "Aucun mandat"
            : `${(page - 1) * PAR_PAGE_MANDATS + 1}–${Math.min(page * PAR_PAGE_MANDATS, total)} sur ${total} mandat${total > 1 ? "s" : ""}`}
        </p>
        <div className="flex gap-2">
          {page > 1 ? (
            <Link
              href={url({ page: page - 1 })}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <ChevronLeft aria-hidden="true" />
              Précédente
            </Link>
          ) : null}
          {page < pages ? (
            <Link
              href={url({ page: page + 1 })}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Suivante
              <ChevronRight aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </nav>
    </section>
  );
}
