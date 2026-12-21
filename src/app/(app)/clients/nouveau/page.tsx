import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireOuverture } from "@/components/clients/formulaire-ouverture";
import { z } from "zod";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { chargerProspectPourOuverture } from "@/lib/prospects/service";
import { ouvrirClientAction, verifierDoublonsAction } from "./actions";

export const metadata: Metadata = { title: "Ouverture d'un client" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PageNouveauClient({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("client.ecrire", "/clients/nouveau");
  const parametre = (await searchParams)["prospect"];
  const prospectId = z.uuid().safeParse(parametre).data;
  const texte = await db.texteConsentement.findFirst({
    where: { code: "traitement_donnees", actif: true },
    orderBy: { version: "desc" },
    select: { titre: true, version: true },
  });
  // Conversion d'un prospect (FMS lot 5, étape 5.3) : le formulaire est prérempli.
  const prospect =
    prospectId && utilisateur.permissions.includes("prospect.gerer")
      ? await transactionPour(utilisateur.contexte, (tx) =>
          chargerProspectPourOuverture(tx, prospectId),
        )
      : null;
  return (
    <section aria-labelledby="titre" className="mx-auto max-w-5xl space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/clients" className="hover:underline">
          Clients
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Ouverture</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Ouverture d&apos;un client
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Identité, services souhaités dans les trois entités, consentement. Les doublons sont
          contrôlés pendant la saisie.
        </p>
      </div>
      <FormulaireOuverture
        action={ouvrirClientAction}
        verifierDoublons={verifierDoublonsAction}
        entitesUtilisateur={utilisateur.entites}
        texteConsentement={texte}
        prospect={prospect ?? undefined}
      />
    </section>
  );
}
