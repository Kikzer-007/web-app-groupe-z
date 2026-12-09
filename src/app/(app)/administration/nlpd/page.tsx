import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { exiger } from "@/lib/authz";
import { formaterDateHeure, nomCollaborateur } from "@/lib/format";
import { chargerEffacements } from "@/lib/nlpd/service";
import { ouvrirDossierAction } from "./actions";

export const metadata: Metadata = { title: "nLPD" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

const LIBELLES_STATUT = {
  planifie: "Planifié",
  partiel: "Partiel",
  termine: "Terminé",
  refuse: "Refusé",
} as const;

/**
 * nLPD (administrateur, Q18) : ouvrir le dossier d'un client par son numéro
 * groupe pour l'exporter ou l'effacer ; historique des effacements.
 */
export default async function PageNlpd({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db } = await exiger("nlpd.exporter", "/administration/nlpd");
  const recherche = schemaRecherche.safeParse(await searchParams);
  const erreur = recherche.success ? recherche.data.erreur : undefined;
  const effacements = await chargerEffacements(db);
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/administration" className="hover:underline">
          Administration
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">nLPD</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          nLPD : export et effacement
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Droit d&apos;accès (export de toutes les données d&apos;un client) et droit à
          l&apos;effacement, dans le respect des durées de conservation légales. Chaque opération
          est journalisée avec son motif.
        </p>
      </div>
      {erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {erreur}
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Ouvrir le dossier d&apos;un client</CardTitle>
          <CardDescription>
            Numéro groupe tel qu&apos;il figure sur la fiche (ex. Z-000042). L&apos;ouverture du
            dossier est journalisée.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={ouvrirDossierAction} className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="numero">N° groupe</Label>
              <Input id="numero" name="numero" required placeholder="Z-000042" className="w-48" />
            </div>
            <Button type="submit">Ouvrir le dossier</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Effacements</CardTitle>
          <CardDescription>Les cinquante derniers, du plus récent au plus ancien.</CardDescription>
        </CardHeader>
        <CardContent>
          {effacements.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucun effacement.</p>
          ) : (
            <Table>
              <TableCaption className="sr-only">Effacements nLPD</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Demandé le</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Motif</TableHead>
                  <TableHead>Par</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {effacements.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{formaterDateHeure(e.demandeLe)}</TableCell>
                    <TableCell>
                      <Link
                        href={`/administration/nlpd/${e.client.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {e.client.numeroGroupe}
                      </Link>
                    </TableCell>
                    <TableCell>{LIBELLES_STATUT[e.statut]}</TableCell>
                    <TableCell className="max-w-md truncate">{e.motif}</TableCell>
                    <TableCell>{nomCollaborateur(e.demandePar)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
