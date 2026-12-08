import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Accès refusé" };

export default async function PageAccesRefuse({
  searchParams,
}: {
  searchParams: Promise<{ permission?: string | string[] }>;
}) {
  const params = await searchParams;
  const permission = typeof params.permission === "string" ? params.permission : "";
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        className="border-border bg-background w-full max-w-md rounded-xl border p-8 shadow-sm"
        aria-labelledby="titre"
      >
        <p className="text-danger text-sm font-medium">Erreur 403</p>
        <h1 id="titre" className="mt-1 text-2xl font-semibold">
          Accès refusé
        </h1>
        <p className="mt-3 text-sm">
          Votre rôle ne vous donne pas accès à cette page. Si vous pensez qu&apos;il s&apos;agit
          d&apos;une erreur, contactez un administrateur. Cette tentative a été enregistrée dans le
          journal d&apos;audit.
        </p>
        {permission ? (
          <p className="text-muted-foreground mt-2 font-mono text-xs">Permission : {permission}</p>
        ) : null}
        <Button asChild className="mt-6">
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </section>
    </main>
  );
}
