"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/** Classe du bouton qui ouvre la fenêtre « Modifier le mandat » (même valeur dans ModifierMandat). */
const CLASSE_DECLENCHEUR_MODIFIER = "declencheur-modifier-mandat";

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
        const bouton = document.querySelector<HTMLButtonElement>(`.${CLASSE_DECLENCHEUR_MODIFIER}`);
        if (bouton) {
          e.preventDefault();
          bouton.click();
        }
      }}
    >
      {children}
    </Link>
  );
}
