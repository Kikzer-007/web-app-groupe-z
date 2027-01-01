"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { FENETRE_MODIFIER_MANDAT } from "@/components/mandats/fenetres-mandat";
import { ouvrirFenetre } from "@/components/ui/fenetre";

/**
 * Lien « Compléter » : si la fenêtre de modification est déjà dans la page
 * (onglet Aperçu), il l'ouvre directement ; sinon il mène à l'Aperçu avec
 * `?modifier=1`, qui l'ouvre au chargement.
 */
export function LienModifierMandat({
  mandatId,
  className,
  children,
}: {
  mandatId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={`/mandats/${mandatId}?onglet=apercu&modifier=1`}
      className={className}
      onClick={(e) => {
        if (ouvrirFenetre(FENETRE_MODIFIER_MANDAT)) e.preventDefault();
      }}
    >
      {children}
    </Link>
  );
}
