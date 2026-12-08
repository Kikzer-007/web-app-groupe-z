"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Erreur inattendue dans une page : message sobre, aucun détail technique à l'écran. */
export default function PageErreur({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        className="border-border bg-background w-full max-w-md rounded-xl border p-8 shadow-sm"
        aria-labelledby="titre"
      >
        <p className="text-danger text-sm font-medium">Erreur</p>
        <h1 id="titre" className="mt-1 text-2xl font-semibold">
          Une erreur est survenue
        </h1>
        <p className="mt-3 text-sm">
          L&apos;opération n&apos;a pas pu aboutir. Réessayez ; si le problème persiste, signalez-le
          au support informatique en indiquant la référence ci-dessous.
        </p>
        {error.digest ? (
          <p className="text-muted-foreground mt-2 font-mono text-xs">Référence : {error.digest}</p>
        ) : null}
        <Button onClick={reset} className="mt-6">
          Réessayer
        </Button>
      </section>
    </main>
  );
}
