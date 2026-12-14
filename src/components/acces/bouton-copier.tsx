"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Picto qui copie un texte (l'identifiant de connexion) dans le presse-papiers. */
export function BoutonCopier({ texte, libelle }: { texte: string; libelle: string }) {
  const [copie, setCopie] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={libelle}
      title={copie ? "Copié" : libelle}
      className="text-muted-foreground"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texte);
          setCopie(true);
          setTimeout(() => setCopie(false), 1500);
        } catch {
          setCopie(false);
        }
      }}
    >
      {copie ? (
        <Check aria-hidden="true" className="text-emerald-600" />
      ) : (
        <Copy aria-hidden="true" />
      )}
    </Button>
  );
}
