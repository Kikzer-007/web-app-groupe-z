import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { BadgesEntites } from "@/components/clients/badges-entites";
import { Badge } from "@/components/ui/badge";
import { journaliserLecture } from "@/lib/audit";
import { exiger } from "@/lib/authz";
import { LIBELLES_STATUT_CLIENT } from "@/lib/clients/referentiels";

const schemaParams = z.object({ id: z.uuid() });

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Fiche client" };

/**
 * Fiche client groupe : en-tête en phase 1 étape 3 ; les volets, l'historique,
 * les documents et les liens arrivent à l'étape 4.
 */
export default async function PageClient({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db, contexte } = await exiger("client.lire", `/clients/${lu.data.id}`);
  const client = await db.client.findUnique({
    where: { id: lu.data.id },
    select: {
      id: true,
      numeroGroupe: true,
      nom: true,
      type: true,
      statut: true,
      ide: true,
      email: true,
      telephone: true,
      npa: true,
      localite: true,
      entites: { select: { statut: true, entite: { select: { code: true } } } },
    },
  });
  if (!client) {
    notFound();
  }
  await journaliserLecture(contexte, {
    ressource: "client",
    ressourceId: client.id,
    clientId: client.id,
  });
  const ouvert = (await searchParams)["ouvert"] === "1";

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/clients" className="hover:underline">
          Clients
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{client.numeroGroupe}</span>
      </nav>
      {ouvert ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          Client ouvert sous le numéro {client.numeroGroupe}. Le consentement est à faire signer.
        </p>
      ) : null}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-muted-foreground font-mono text-xs">{client.numeroGroupe}</p>
          <h1 id="titre" className="text-2xl font-semibold">
            {client.nom}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {client.type === "societe" ? (client.ide ?? "Société") : "Personne"}
            {client.email ? ` · ${client.email}` : ""}
            {client.telephone ? ` · ${client.telephone}` : ""}
            {client.localite ? ` · ${[client.npa, client.localite].filter(Boolean).join(" ")}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={client.statut === "actif" ? "secondary" : "outline"}>
            {LIBELLES_STATUT_CLIENT[client.statut]}
          </Badge>
          <BadgesEntites
            relations={client.entites.map((e) => ({ code: e.entite.code, statut: e.statut }))}
            libelle="Entités du client"
          />
        </div>
      </header>
      <p className="text-muted-foreground text-sm">
        Volets courtage, fiduciaire et informatique, historique, documents et liens : disponibles à
        l&apos;étape suivante de la phase 1.
      </p>
    </section>
  );
}
