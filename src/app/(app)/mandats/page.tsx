import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, ChevronLeft, ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { PastilleModule } from "@/components/ui/module";
import { initiales } from "@/lib/format";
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
import { Exporter } from "@/components/ui/exporter";
import { lireRetours, Retours } from "@/components/administration/retours";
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
import {
  chargerPortefeuille,
  collaborateursEntite,
  prestationsEntite,
} from "@/lib/mandats/service";
import { NouveauMandat } from "@/components/mandats/nouveau-mandat";
import { chargerAlertesMandats, lire } from "@/lib/finances/service";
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
  const recherche = await searchParams;
  const filtres = lireFiltres(recherche);
  const { erreur } = lireRetours(recherche);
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
  // MAN-01 / MAN-57 : création depuis le portefeuille, parmi les clients visibles
  // sans mandat fiduciaire en cours (la base refuse de toute façon un second mandat).
  const peutCreer = utilisateur.permissions.includes("mandat.creer");
  const creation = peutCreer
    ? await Promise.all([
        db.client.findMany({
          where: {
            statut: { not: "efface" },
            mandats: { none: { entiteId: entite.id, statut: { not: "termine" } } },
          },
          orderBy: { nom: "asc" },
          select: { id: true, nom: true, numeroGroupe: true },
        }),
        prestationsEntite(db, entite.id),
      ])
    : null;
  // FMS lot 3, étape 3.4 : seuil de budget franchi cette année (RLS : responsable, direction).
  const alertes = await lire(utilisateur, (tx) =>
    chargerAlertesMandats(
      tx,
      lignes.map((l) => l.id),
      new Date().getUTCFullYear(),
    ),
  );
  const personnes = collaborateurs.map((c) => [c.id, `${c.nom} ${c.prenom}`] as const);
  const page = Math.min(filtres.page, pages);
  const url = (remplacer: Partial<Record<keyof FiltresPortefeuille, string | number>>) => {
    const p = parametresFiltres(filtres, remplacer).toString();
    return p ? `/mandats?${p}` : "/mandats";
  };
  const exporter = parametresFiltres(filtres, { page: undefined }).toString();

  // « Plus de filtres » s'ouvre de lui-même quand l'un de ses filtres est utilisé.
  const avances = [
    filtres.responsable,
    filtres.membre,
    filtres.equipe,
    filtres.prestation,
    filtres.realisePar,
    filtres.canton,
    filtres.facturation,
    filtres.exercice,
  ].filter((v) => v !== undefined).length;
  const filtresActifs =
    avances > 0 ||
    Boolean(filtres.q) ||
    filtres.incomplets === "1" ||
    filtres.statut !== "en_cours";
  const rapides = [
    {
      libelle: "Mes mandats",
      href: "/mandats",
      actif: filtres.vue === "mes" && !filtres.incomplets && filtres.statut === "en_cours",
    },
    {
      libelle: "Tous les mandats",
      href: "/mandats?vue=tous",
      actif: filtres.vue === "tous" && !filtres.incomplets && filtres.statut === "en_cours",
    },
    {
      libelle: "À compléter",
      href: url({ incomplets: "1", statut: "en_cours", page: 1 }),
      actif: filtres.incomplets === "1",
    },
    {
      libelle: "En préparation",
      href: url({ statut: "en_preparation", incomplets: "", page: 1 }),
      actif: filtres.statut === "en_preparation",
    },
    {
      libelle: "En résiliation",
      href: url({ statut: "en_resiliation", incomplets: "", page: 1 }),
      actif: filtres.statut === "en_resiliation",
    },
  ];

  return (
    <section aria-labelledby="titre" className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <PastilleModule module="mandats" taille="lg">
            <Briefcase />
          </PastilleModule>
          <div>
            <h1 id="titre" className="text-3xl">
              Mandats
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">Les mandats fiduciaires.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Exporter route="/api/mandats/export" parametres={new URLSearchParams(exporter)} />
          {creation ? (
            <NouveauMandat
              clients={creation[0]}
              collaborateurs={collaborateurs}
              prestations={creation[1]}
              utilisateurId={utilisateur.id}
              ouvrirAuChargement={recherche["nouveau"] === "1"}
            />
          ) : null}
        </div>
      </div>
      <OngletsMandats courant="portefeuille" />
      <Retours erreur={erreur} />

      <form
        method="get"
        action="/mandats"
        role="search"
        aria-label="Filtrer les mandats"
        className="space-y-3"
      >
        <input type="hidden" name="vue" value={filtres.vue} />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-64 flex-1">
            <Label htmlFor="q" className="sr-only">
              Client ou numéro
            </Label>
            <Search
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
            />
            <Input
              id="q"
              name="q"
              type="search"
              defaultValue={filtres.q ?? ""}
              placeholder="Chercher un client ou un numéro…"
              maxLength={100}
              className="h-11 rounded-xl bg-white pl-10"
            />
          </div>
          <Label htmlFor="statut" className="sr-only">
            Statut
          </Label>
          <NativeSelect
            id="statut"
            name="statut"
            defaultValue={filtres.statut}
            className="h-11 rounded-xl bg-white"
          >
            <NativeSelectOption value="en_cours">Non terminés</NativeSelectOption>
            <NativeSelectOption value="tous">Tous les statuts</NativeSelectOption>
            {Object.entries(LIBELLES_STATUT_MANDAT).map(([code, libelle]) => (
              <NativeSelectOption key={code} value={code}>
                {libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button type="submit" size="lg" variant="outline">
            Filtrer
          </Button>
        </div>

        <details
          open={avances > 0}
          className="group rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 open:p-5 [&:not([open])]:w-fit"
        >
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium group-open:mb-4 group-open:p-0">
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            Plus de filtres
            {avances > 0 ? (
              <span className="rounded-full bg-(--module-mandats) px-2 text-xs text-white">
                {avances}
              </span>
            ) : null}
          </summary>
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <Button type="submit" variant="outline">
                Appliquer
              </Button>
              <Link
                href={filtres.vue === "tous" ? "/mandats?vue=tous" : "/mandats"}
                className={buttonVariants({ variant: "ghost" })}
              >
                Effacer
              </Link>
            </div>
          </div>
        </details>
      </form>

      <nav aria-label="Vue">
        <ul className="flex flex-wrap gap-2">
          {rapides.map((r) => (
            <li key={r.libelle}>
              <Link
                href={r.href}
                aria-current={r.actif ? "page" : undefined}
                className={cn(
                  "inline-block rounded-full px-4 py-2 text-sm font-medium transition-colors",
                  r.actif
                    ? "bg-(--module-mandats) text-white"
                    : "bg-white ring-1 ring-black/10 hover:ring-(--module-mandats)",
                )}
              >
                {r.libelle}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {lignes.length === 0 ? (
        <div className="text-muted-foreground space-y-2 rounded-2xl bg-white p-6 text-sm ring-1 ring-black/5">
          <p>
            {filtres.vue === "mes"
              ? "Aucun mandat dont vous êtes membre ne correspond. Essayez « Tous les mandats »."
              : "Aucun mandat ne correspond."}
          </p>
          {filtresActifs ? (
            <p>
              <Link
                href={filtres.vue === "tous" ? "/mandats?vue=tous" : "/mandats"}
                className="text-foreground underline"
              >
                Effacer les filtres
              </Link>
            </p>
          ) : peutCreer ? (
            <p>Pour ouvrir un mandat fiduciaire, utilisez « Nouveau mandat » en haut de page.</p>
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
          <Table
            aria-label="Portefeuille des mandats"
            className="[&_td]:py-3.5 [&_td]:whitespace-normal"
          >
            <TableHeader>
              <TableRow className="bg-muted/60">
                <TableHead className="pl-5">Client</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Responsable</TableHead>
                <TableHead>Nous nous occupons de</TableHead>
                <TableHead>Début</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lignes.map((m) => {
                const responsable = m.membres.find((e) => e.role === "responsable");
                const manque = aCompleter(m);
                return (
                  <TableRow key={m.id}>
                    <TableCell className="pl-5 [overflow-wrap:anywhere]">
                      <Link href={`/mandats/${m.id}`} className="font-medium hover:underline">
                        {m.client.nom}
                      </Link>
                      <span className="text-muted-foreground block text-xs">
                        <span className="font-mono">{m.numero}</span>
                        {" · "}
                        <Link
                          href={`/clients/${m.client.id}?onglet=fiduciaire`}
                          className="font-mono hover:underline"
                        >
                          {m.client.numeroGroupe}
                        </Link>
                        {m.client.canton ? ` · ${m.client.canton}` : ""}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={VARIANTE_STATUT[m.statut]}>
                        {LIBELLES_STATUT_MANDAT[m.statut]}
                      </Badge>
                      {alertes.get(m.id) === "depassement" ? (
                        <Badge variant="destructive" className="ml-1">
                          Budget dépassé
                        </Badge>
                      ) : alertes.get(m.id) === "avertissement" ? (
                        <Badge
                          variant="outline"
                          className="ml-1 border-amber-400 bg-amber-50 text-amber-900"
                        >
                          Budget à surveiller
                        </Badge>
                      ) : null}
                      {manque.length > 0 ? (
                        <span className="mt-1 block text-xs text-(--module-taches)">
                          À compléter : {manque.map((i) => LIBELLES_A_COMPLETER[i]).join(", ")}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {responsable ? (
                        <span className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="grid size-7 shrink-0 place-items-center rounded-full bg-(--module-mandats) text-[0.65rem] font-semibold text-white"
                          >
                            {initiales(nomCollaborateur(responsable.utilisateur))}
                          </span>
                          {nomCollaborateur(responsable.utilisateur)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">À désigner</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {m.prestations.length === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : null}
                      <ul
                        className="flex flex-wrap gap-1"
                        aria-label={`Prestations de ${m.numero}`}
                      >
                        {m.prestations.map((p) => (
                          <li key={p.prestation.code}>
                            <Badge
                              variant={p.realisePar === "nous" ? "secondary" : "outline"}
                              className={cn(
                                "max-w-56",
                                p.realisePar !== "nous" && "text-muted-foreground",
                              )}
                              title={p.prestation.libelle}
                            >
                              <span className="min-w-0 truncate">{p.prestation.libelle}</span>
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
                    <TableCell className="whitespace-nowrap">
                      {m.debut ? formaterDate(m.debut) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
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
