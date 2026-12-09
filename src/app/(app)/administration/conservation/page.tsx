import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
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
import { LIBELLES_CATEGORIE_DOCUMENT } from "@/lib/clients/referentiels";
import { CATEGORIES_DOCUMENT } from "@/lib/documents/regles";
import { LIBELLES_POINT_DEPART, POINTS_DEPART } from "@/lib/nlpd/regles";
import { chargerDurees } from "@/lib/nlpd/service";
import { modifierDureeAction } from "../nlpd/actions";

export const metadata: Metadata = { title: "Durées de conservation" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

/**
 * Durées de conservation par catégorie de document (Q15) : durée en mois,
 * base légale, point de départ. Appliquées à l'aperçu et à l'exécution des
 * effacements. Modifiables par l'administrateur (`nlpd.effacer`).
 */
export default async function PageConservation({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db } = await exiger("nlpd.effacer", "/administration/conservation");
  const recherche = schemaRecherche.safeParse(await searchParams);
  const message = recherche.success ? recherche.data.message : undefined;
  const erreur = recherche.success ? recherche.data.erreur : undefined;
  const durees = await chargerDurees(db);
  const parCategorie = new Map(durees.map((d) => [d.categorie, d]));
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/administration" className="hover:underline">
          Administration
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Durées de conservation</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Durées de conservation
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          À l&apos;effacement d&apos;un client, un document est conservé (détaché de
          l&apos;identité) jusqu&apos;à l&apos;échéance de sa catégorie, puis purgé. Valeurs
          validées le 08.12.2026 (Q15) ; toute modification est journalisée.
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
      <Table>
        <TableCaption className="sr-only">Durées de conservation par catégorie</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Catégorie</TableHead>
            <TableHead>Durée (mois)</TableHead>
            <TableHead>Point de départ</TableHead>
            <TableHead>Base légale</TableHead>
            <TableHead>
              <span className="sr-only">Action</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {CATEGORIES_DOCUMENT.map((categorie) => {
            const duree = parCategorie.get(categorie);
            const id = `duree-${categorie}`;
            return (
              <TableRow key={categorie}>
                <TableCell className="font-medium">
                  <label htmlFor={`${id}-mois`}>{LIBELLES_CATEGORIE_DOCUMENT[categorie]}</label>
                </TableCell>
                <TableCell>
                  <Input
                    id={`${id}-mois`}
                    name="dureeMois"
                    form={id}
                    type="number"
                    min={1}
                    max={600}
                    required
                    defaultValue={duree?.dureeMois ?? 12}
                    className="w-24"
                    aria-label={`Durée en mois : ${LIBELLES_CATEGORIE_DOCUMENT[categorie]}`}
                  />
                </TableCell>
                <TableCell>
                  <NativeSelect
                    name="pointDepart"
                    form={id}
                    defaultValue={duree?.pointDepart ?? "fin_relation"}
                    aria-label={`Point de départ : ${LIBELLES_CATEGORIE_DOCUMENT[categorie]}`}
                  >
                    {POINTS_DEPART.map((p) => (
                      <NativeSelectOption key={p} value={p}>
                        {LIBELLES_POINT_DEPART[p]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </TableCell>
                <TableCell>
                  <Input
                    name="baseLegale"
                    form={id}
                    required
                    maxLength={200}
                    defaultValue={duree?.baseLegale ?? ""}
                    aria-label={`Base légale : ${LIBELLES_CATEGORIE_DOCUMENT[categorie]}`}
                  />
                </TableCell>
                <TableCell>
                  <form id={id} action={modifierDureeAction}>
                    <input type="hidden" name="categorie" value={categorie} />
                    <Button type="submit" variant="outline" size="sm">
                      Enregistrer
                      <span className="sr-only"> {LIBELLES_CATEGORIE_DOCUMENT[categorie]}</span>
                    </Button>
                  </form>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
