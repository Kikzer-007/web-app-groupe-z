import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { exiger } from "@/lib/authz";
import { LIBELLES_STATUT_MANDAT } from "@/lib/mandats/regles";
import { collaborateursEntite, prestationsEntite } from "@/lib/mandats/service";
import { creerMandat } from "./actions";

export const metadata: Metadata = { title: "Nouveau mandat" };

const schemaRecherche = z.object({ client: z.uuid() });

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Créer un mandat fiduciaire (FMS lot 1, étape 1.3, écran 3), depuis
 * l'onglet Fiduciaire de la fiche client. Le portefeuille (étape 1.5)
 * y mènera aussi.
 */
export default async function PageNouveauMandat({ searchParams }: Props) {
  const recherche = await searchParams;
  const lu = schemaRecherche.safeParse(recherche);
  if (!lu.success) {
    notFound();
  }
  const { db, utilisateur } = await exiger(
    "mandat.creer",
    `/mandats/nouveau?client=${lu.data.client}`,
  );
  const [client, entite] = await Promise.all([
    db.client.findUnique({
      where: { id: lu.data.client },
      select: { id: true, numeroGroupe: true, nom: true, statut: true },
    }),
    db.entite.findUniqueOrThrow({ where: { code: "fiduciaire" }, select: { id: true } }),
  ]);
  if (!client || client.statut === "efface") {
    notFound();
  }
  const ouvert = await db.mandat.findFirst({
    where: { clientId: client.id, entiteId: entite.id, statut: { not: "termine" } },
    select: { id: true, numero: true, statut: true },
  });
  const [collaborateurs, prestations] = ouvert
    ? [[], []]
    : await Promise.all([collaborateursEntite(db, entite.id), prestationsEntite(db, entite.id)]);
  const { erreur } = lireRetours(recherche);
  const ficheClient = `/clients/${client.id}?onglet=fiduciaire`;

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/clients" className="hover:underline">
          Clients
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href={ficheClient} className="hover:underline">
          {client.nom}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Nouveau mandat</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Nouveau mandat fiduciaire
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {client.nom} ({client.numeroGroupe}) · le mandat est créé en préparation ; il
          s&apos;active depuis sa fiche.
        </p>
      </div>
      <Retours erreur={erreur} />

      {ouvert ? (
        <Card>
          <CardHeader>
            <CardTitle>Ce client a déjà un mandat fiduciaire</CardTitle>
            <CardDescription>
              Un seul mandat en cours par client et par entité ; un nouveau mandat se crée une fois
              le précédent terminé.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href={`/mandats/${ouvert.id}`} className="text-action hover:underline">
              Mandat {ouvert.numero} ({LIBELLES_STATUT_MANDAT[ouvert.statut].toLowerCase()})
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <form action={creerMandat} className="space-y-5">
              <input type="hidden" name="clientId" value={client.id} />
              <div className="max-w-sm space-y-1.5">
                <Label htmlFor="responsable">Responsable du mandat</Label>
                <NativeSelect
                  id="responsable"
                  name="responsableId"
                  className="w-full"
                  defaultValue={
                    collaborateurs.some((c) => c.id === utilisateur.id) ? utilisateur.id : ""
                  }
                  required
                >
                  <NativeSelectOption value="" disabled>
                    Choisir…
                  </NativeSelectOption>
                  {collaborateurs.map((c) => (
                    <NativeSelectOption key={c.id} value={c.id}>
                      {c.nom} {c.prenom}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Prestations (réalisées par nous)</legend>
                <p className="text-muted-foreground text-xs">
                  Le détail (qui la fait, fréquence) se règle ensuite dans l&apos;onglet
                  Prestations.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {prestations.map((p) => (
                    <div key={p.id} className="flex items-center gap-2">
                      <input
                        id={`prestation-${p.id}`}
                        name="prestationIds"
                        value={p.id}
                        type="checkbox"
                        className="border-input size-4 rounded"
                      />
                      <Label htmlFor={`prestation-${p.id}`} className="font-normal">
                        {p.libelle}
                      </Label>
                    </div>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-1.5">
                <Label htmlFor="remarques">Remarques</Label>
                <Textarea id="remarques" name="remarques" maxLength={2000} rows={3} />
              </div>
              <div className="flex gap-3">
                <Button type="submit">Créer le mandat</Button>
                <Button variant="outline" asChild>
                  <Link href={ficheClient}>Annuler</Link>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
