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
import { transactionPour } from "@/lib/db";
import { LIBELLES_STATUT_PROSPECT } from "@/lib/prospects/regles";
import { rechercherProspects } from "@/lib/prospects/service";
import { effacerProspectAction, ouvrirDossierAction } from "./actions";

export const metadata: Metadata = { title: "nLPD" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
  prospect: z.string().trim().min(2).max(100).optional().catch(undefined),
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
  const { db, utilisateur } = await exiger("nlpd.exporter", "/administration/nlpd");
  const recherche = schemaRecherche.safeParse(await searchParams);
  const erreur = recherche.success ? recherche.data.erreur : undefined;
  const message = recherche.success ? recherche.data.message : undefined;
  const texteProspect = recherche.success ? recherche.data.prospect : undefined;
  const effacements = await chargerEffacements(db);
  // Prospects (FMS lot 5, étape 5.3) : droit d'accès et effacement.
  const prospects = texteProspect
    ? await transactionPour(utilisateur.contexte, (tx) => rechercherProspects(tx, texteProspect))
    : [];
  const peutEffacer = utilisateur.permissions.includes("nlpd.effacer");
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
        <h1 id="titre" className="text-3xl">
          nLPD : export et effacement
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Droit d&apos;accès (export de toutes les données d&apos;un client) et droit à
          l&apos;effacement, dans le respect des durées de conservation légales. Chaque opération
          est journalisée avec son motif.
        </p>
      </div>
      {message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {message}
        </p>
      ) : null}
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
              <Input
                id="numero"
                name="numero"
                required
                placeholder="Z-000042"
                maxLength={12}
                pattern="\s*([zZ]-?)?[0-9]{1,6}\s*"
                title="Numéro groupe : Z-000042 ou simplement 42."
                autoComplete="off"
                className="w-48"
              />
            </div>
            <Button type="submit">Ouvrir le dossier</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Prospects</CardTitle>
          <CardDescription>
            Un prospect n&apos;a pas de numéro groupe : retrouvez-le par son nom ou son e-mail. Sans
            activité depuis 24 mois, il est effacé chaque nuit sans intervention.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            method="get"
            className="flex flex-wrap items-end gap-3"
            aria-label="Rechercher un prospect"
          >
            <div className="space-y-1.5">
              <Label htmlFor="prospect">Nom ou e-mail</Label>
              <Input
                id="prospect"
                name="prospect"
                minLength={2}
                required
                defaultValue={texteProspect ?? ""}
                className="w-64"
              />
            </div>
            <Button type="submit" variant="outline">
              Rechercher
            </Button>
          </form>
          {texteProspect && prospects.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucun prospect ne correspond.</p>
          ) : null}
          {prospects.length > 0 ? (
            <ul className="space-y-4" aria-label="Prospects trouvés">
              {prospects.map((p) => (
                <li key={p.id} className="space-y-2 rounded-xl p-3 ring-1 ring-black/10">
                  <p className="text-sm">
                    <span className="font-medium">{p.nom}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {p.email ?? "sans e-mail"} · {LIBELLES_STATUT_PROSPECT[p.statut]} · créé le{" "}
                      {formaterDateHeure(p.createdAt)}
                    </span>
                  </p>
                  <form
                    method="get"
                    action={`/api/nlpd/prospects/${p.id}`}
                    className="flex flex-wrap items-end gap-2"
                    aria-label={`Exporter les données de ${p.nom}`}
                  >
                    <div className="space-y-1">
                      <Label htmlFor={`motif-export-${p.id}`}>Motif de l&apos;export</Label>
                      <Input
                        id={`motif-export-${p.id}`}
                        name="motif"
                        minLength={10}
                        required
                        className="w-72"
                      />
                    </div>
                    <Button type="submit" variant="outline" size="sm">
                      Exporter (JSON)
                    </Button>
                  </form>
                  {peutEffacer && p.statut !== "converti" ? (
                    <form
                      action={effacerProspectAction}
                      className="flex flex-wrap items-end gap-2"
                      aria-label={`Effacer ${p.nom}`}
                    >
                      <input type="hidden" name="prospectId" value={p.id} />
                      <div className="space-y-1">
                        <Label htmlFor={`motif-effacement-${p.id}`}>
                          Motif de l&apos;effacement
                        </Label>
                        <Input
                          id={`motif-effacement-${p.id}`}
                          name="motif"
                          minLength={10}
                          required
                          className="w-72"
                        />
                      </div>
                      <label className="flex items-center gap-2 pb-2 text-sm">
                        <input type="checkbox" name="confirmation" required />
                        Effacement définitif
                      </label>
                      <Button type="submit" variant="destructive" size="sm">
                        Effacer
                      </Button>
                    </form>
                  ) : null}
                  {p.statut === "converti" ? (
                    <p className="text-muted-foreground text-xs">
                      Converti : son effacement suit celui du client.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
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
