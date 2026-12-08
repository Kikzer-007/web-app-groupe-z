import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireOuverture } from "@/components/clients/formulaire-ouverture";
import { exiger } from "@/lib/authz";
import { ouvrirClientAction, verifierDoublonsAction } from "./actions";

export const metadata: Metadata = { title: "Ouverture d'un client" };

export default async function PageNouveauClient() {
  const { db, utilisateur } = await exiger("client.ecrire", "/clients/nouveau");
  const texte = await db.texteConsentement.findFirst({
    where: { code: "traitement_donnees", actif: true },
    orderBy: { version: "desc" },
    select: { titre: true, version: true },
  });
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
      />
    </section>
  );
}
