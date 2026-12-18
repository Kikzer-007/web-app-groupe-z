import type { Metadata } from "next";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { BadgesEntites } from "@/components/clients/badges-entites";
import { FiltresListe } from "@/components/clients/filtres-liste";
import { LIBELLES_NIVEAU } from "@/lib/potentiel/score";
import { Pagination } from "@/components/clients/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Exporter } from "@/components/ui/exporter";
import { exiger } from "@/lib/authz";
import { rechercherClients } from "@/lib/clients/liste";
import { lireParametresListe } from "@/lib/clients/recherche";
import { LIBELLES_STATUT_CLIENT } from "@/lib/clients/referentiels";

export const metadata: Metadata = { title: "Clients" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Liste des clients du groupe : recherche unique, filtres entité / conseiller /
 * statut, tri, pagination. Les paramètres vivent dans l'URL. La base applique
 * RLS : la liste ne montre jamais plus que ce que l'appelant peut lire.
 */
export default async function PageClients({ searchParams }: Props) {
  const { db, contexte, utilisateur } = await exiger("client.lire", "/clients");
  const brutes = await searchParams;
  const params = lireParametresListe(brutes);
  const brut = Object.fromEntries(
    Object.entries(brutes).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  const [resultat, conseillers] = await Promise.all([
    rechercherClients(contexte, params),
    db.utilisateur.findMany({
      where: { actif: true, affectations: { some: {} } },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true },
    }),
  ]);
  const peutCreer = utilisateur.permissions.includes("client.ecrire");

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="titre" className="text-2xl font-semibold">
            Clients
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Fiche unique du groupe : un client est partagé par le courtage, la fiduciaire et
            l&apos;informatique.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {utilisateur.permissions.includes("client.exporter") ? (
            <Exporter
              route="/api/clients/export"
              parametres={brut}
              description="Toutes les pages, avec la recherche et les filtres. L'export est journalisé."
            />
          ) : null}
          {peutCreer ? (
            <Link href="/clients/nouveau" className={buttonVariants()}>
              <UserPlus aria-hidden="true" />
              Ouvrir un client
            </Link>
          ) : null}
        </div>
      </div>

      <FiltresListe
        params={params}
        conseillers={conseillers}
        entitesVisibles={utilisateur.entites}
      />

      <Table>
        <TableCaption className="sr-only">
          Résultats : {resultat.total} client{resultat.total > 1 ? "s" : ""}
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="w-28">N° groupe</TableHead>
            <TableHead>Nom</TableHead>
            <TableHead>Localité</TableHead>
            <TableHead>Entités</TableHead>
            <TableHead>Conseillers</TableHead>
            <TableHead>Potentiel</TableHead>
            <TableHead>Statut</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {resultat.lignes.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-muted-foreground py-8 text-center">
                Aucun client ne correspond à cette recherche.
              </TableCell>
            </TableRow>
          ) : (
            resultat.lignes.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-mono text-xs">{c.numeroGroupe}</TableCell>
                <TableCell>
                  <Link href={`/clients/${c.id}`} className="font-medium hover:underline">
                    {c.nom}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    {c.type === "societe" ? (c.ide ?? "Société") : "Personne"}
                    {c.email ? ` · ${c.email}` : ""}
                  </p>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {[c.npa, c.localite].filter(Boolean).join(" ") || "—"}
                </TableCell>
                <TableCell>
                  <BadgesEntites relations={c.entites} libelle={`Entités de ${c.nom}`} />
                </TableCell>
                <TableCell className="text-muted-foreground text-xs">
                  {c.conseillers.length === 0
                    ? "—"
                    : c.conseillers.map((k) => `${k.prenom} ${k.nom}`).join(", ")}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={c.potentiel.niveau === "eleve" ? "default" : "outline"}
                    title={LIBELLES_NIVEAU[c.potentiel.niveau]}
                  >
                    <span className="sr-only">{LIBELLES_NIVEAU[c.potentiel.niveau]} : </span>
                    {c.potentiel.detenus} / {c.potentiel.pertinents}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={c.statut === "actif" ? "secondary" : "outline"}>
                    {LIBELLES_STATUT_CLIENT[c.statut]}
                  </Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <Pagination params={params} total={resultat.total} pages={resultat.pages} />
    </section>
  );
}
