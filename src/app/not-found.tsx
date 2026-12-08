import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function PageIntrouvable() {
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        className="border-border bg-background w-full max-w-md rounded-xl border p-8 shadow-sm"
        aria-labelledby="titre"
      >
        <p className="text-muted-foreground text-sm font-medium">Erreur 404</p>
        <h1 id="titre" className="mt-1 text-2xl font-semibold">
          Page introuvable
        </h1>
        <p className="mt-3 text-sm">L&apos;adresse demandée n&apos;existe pas ou a été déplacée.</p>
        <Button asChild className="mt-6">
          <Link href="/">Retour à l&apos;accueil</Link>
        </Button>
      </section>
    </main>
  );
}
