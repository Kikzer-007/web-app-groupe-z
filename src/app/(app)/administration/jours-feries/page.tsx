import type { Metadata } from "next";
import Link from "next/link";
import { Exporter } from "@/components/ui/exporter";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { lireAnneeFeries } from "@/lib/capacite/regles";
import { chargerJoursFeries } from "@/lib/capacite/service";
import {
  enregistrerJourFerieAction,
  preremplirJoursFeriesAction,
  supprimerJourFerieAction,
} from "./actions";

export const metadata: Metadata = { title: "Jours fériés" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const FORMAT = new Intl.DateTimeFormat("fr-CH", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/**
 * Jours fériés (FMS lot 4, étape 4.0 ; plan § 5.1 et § 6) : ils retirent une
 * journée de la capacité. Sans canton : toutes les entités ; avec un canton :
 * les entités de ce canton (Vaud, L4-1).
 */
export default async function PageJoursFeries({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("jour_ferie.gerer", "/administration/jours-feries");
  const recherche = await searchParams;
  const { message, erreur } = lireRetours(recherche);
  const annee = lireAnneeFeries(recherche["annee"], new Date().getUTCFullYear());
  const [jours, cantons] = await Promise.all([
    transactionPour(utilisateur.contexte, (tx) => chargerJoursFeries(tx, annee)),
    db.canton.findMany({ orderBy: { code: "asc" }, select: { code: true, libelle: true } }),
  ]);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const selectCanton = (id: string, valeur?: string | null) => (
    <NativeSelect id={id} name="canton" defaultValue={valeur ?? ""} className="w-full">
      <NativeSelectOption value="">Toutes les entités (fédéral)</NativeSelectOption>
      {cantons.map((c) => (
        <NativeSelectOption key={c.code} value={c.code}>
          {c.libelle}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Jours fériés" }]} />
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 id="titre" className="text-3xl">
            Jours fériés
          </h1>
          <Exporter
            route="/api/administration/jours-feries/export"
            parametres={{ annee: String(annee) }}
            description="Les jours fériés de l'année affichée. L'export est journalisé."
          />
        </div>
        <p className="text-muted-foreground mt-1 text-sm">
          Un jour férié retire une journée de la capacité de chaque collaborateur concerné. Sans
          canton, il vaut pour toutes les entités ; avec un canton, pour les entités qui y
          travaillent. Chaque changement est journalisé.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />
      <nav aria-label="Années" className="flex flex-wrap items-center gap-2">
        {[annee - 1, annee, annee + 1].map((a) => (
          <Link
            key={a}
            href={`/administration/jours-feries?annee=${a}`}
            aria-current={a === annee ? "page" : undefined}
            className={buttonVariants({ variant: a === annee ? "default" : "outline", size: "sm" })}
          >
            {a}
          </Link>
        ))}
      </nav>
      <Card>
        <CardHeader>
          <CardTitle>Jours fériés {annee}</CardTitle>
          <CardDescription>
            {jours.length === 0
              ? "Aucun jour férié pour cette année."
              : `${jours.length} jour${jours.length > 1 ? "s" : ""} férié${jours.length > 1 ? "s" : ""}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={preremplirJoursFeriesAction}>
            <input type="hidden" name="annee" value={annee} />
            <Button type="submit" variant="outline">
              Ajouter les jours fériés vaudois {annee}
            </Button>
          </form>
          {jours.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Libellé</TableHead>
                  <TableHead>Canton</TableHead>
                  <TableHead className="sr-only">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jours.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="whitespace-nowrap first-letter:uppercase">
                      {FORMAT.format(j.date)}
                    </TableCell>
                    <TableCell>{j.libelle}</TableCell>
                    <TableCell>{j.canton ?? "Toutes les entités"}</TableCell>
                    <TableCell className="text-right">
                      <details className="inline-block text-left">
                        <summary className="cursor-pointer text-sm underline">Modifier</summary>
                        <form
                          action={enregistrerJourFerieAction}
                          className="mt-2 grid gap-2"
                          aria-label={`Modifier ${j.libelle}`}
                        >
                          <input type="hidden" name="id" value={j.id} />
                          <Label htmlFor={`date-${j.id}`}>Date</Label>
                          <Input
                            id={`date-${j.id}`}
                            name="date"
                            type="date"
                            defaultValue={iso(j.date)}
                            required
                          />
                          <Label htmlFor={`libelle-${j.id}`}>Libellé</Label>
                          <Input
                            id={`libelle-${j.id}`}
                            name="libelle"
                            defaultValue={j.libelle}
                            required
                          />
                          <Label htmlFor={`canton-${j.id}`}>Canton</Label>
                          {selectCanton(`canton-${j.id}`, j.canton)}
                          <Button type="submit" size="sm">
                            Enregistrer
                          </Button>
                        </form>
                        <form action={supprimerJourFerieAction} className="mt-2">
                          <input type="hidden" name="id" value={j.id} />
                          <input type="hidden" name="annee" value={annee} />
                          <Button type="submit" size="sm" variant="outline">
                            Supprimer {j.libelle}
                          </Button>
                        </form>
                      </details>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Ajouter un jour férié</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={enregistrerJourFerieAction}
            className="flex flex-wrap items-end gap-4"
            aria-label="Ajouter un jour férié"
          >
            <input type="hidden" name="annee" value={annee} />
            <div className="space-y-2">
              <Label htmlFor="nouveau-date">Date</Label>
              <Input id="nouveau-date" name="date" type="date" required />
            </div>
            <div className="min-w-60 flex-1 space-y-2">
              <Label htmlFor="nouveau-libelle">Libellé</Label>
              <Input id="nouveau-libelle" name="libelle" required maxLength={120} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="nouveau-canton">Canton</Label>
              {selectCanton("nouveau-canton", "VD")}
            </div>
            <Button type="submit">Ajouter</Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
