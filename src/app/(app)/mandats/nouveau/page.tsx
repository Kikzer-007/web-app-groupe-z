import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { lireRetours, Retours } from "@/components/administration/retours";
import { NouveauMandat } from "@/components/mandats/nouveau-mandat";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exiger } from "@/lib/authz";
import { LIBELLES_STATUT_MANDAT } from "@/lib/mandats/regles";
import { collaborateursEntite, prestationsEntite } from "@/lib/mandats/service";

export const metadata: Metadata = { title: "Nouveau mandat" };

const schemaRecherche = z.object({ client: z.uuid() });

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Créer un mandat fiduciaire (FMS lot 1, étape 1.3, écran 3), depuis
 * l'onglet Fiduciaire de la fiche client : la fenêtre guidée s'ouvre d'elle-même
 * avec ce client. Sans client, la création part du portefeuille (étape « Client »).
 */
export default async function PageNouveauMandat({ searchParams }: Props) {
  const recherche = await searchParams;
  const lu = schemaRecherche.safeParse(recherche);
  if (!lu.success) {
    // Sans client (MAN-03) : la fenêtre de création du portefeuille, étape « Client ».
    const { erreur } = lireRetours(recherche);
    redirect(`/mandats?nouveau=1${erreur ? `&erreur=${encodeURIComponent(erreur)}` : ""}`);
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
          <CardHeader>
            <CardTitle>Créer le mandat</CardTitle>
            <CardDescription>
              Responsable, prestations, puis récapitulatif : la fenêtre vous guide.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <NouveauMandat
              client={client}
              collaborateurs={collaborateurs}
              prestations={prestations}
              utilisateurId={utilisateur.id}
              ouvrirAuChargement
              declencheur={{ libelle: "Créer le mandat…", variante: "default" }}
            />
            <Link href={ficheClient} className={buttonVariants({ variant: "outline" })}>
              Retour à la fiche client
            </Link>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
