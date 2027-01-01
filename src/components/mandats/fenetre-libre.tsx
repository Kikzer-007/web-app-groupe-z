"use client";

import { useId, useRef, type ReactNode } from "react";
import {
  BoutonDeclencheur,
  CLASSES_DIALOGUE,
  EnteteFenetre,
  useOuvertureAuChargement,
  useOuvertureExterne,
  type Declencheur,
} from "@/components/ui/fenetre";
import { cn } from "@/lib/utils";

/**
 * Fenêtre au contenu libre (refonte UX) : pour un parcours qui enchaîne
 * plusieurs formulaires (GET puis POST), comme le lancement d'un processus.
 * Chaque formulaire GET recharge la page : la fenêtre se rouvre alors d'elle-même
 * (`ouvrirAuChargement`). Fenêtre native (`<dialog>`) : Échap ferme.
 */
export function FenetreLibre({
  id: identifiant,
  declencheur,
  titre,
  description,
  children,
  ouvrirAuChargement,
  large = false,
}: {
  /** Identifiant pour l'ouvrir d'ailleurs avec `ouvrirFenetre(id)`. */
  id?: string;
  declencheur: Declencheur;
  titre: string;
  description?: ReactNode;
  children: ReactNode;
  ouvrirAuChargement?: boolean;
  large?: boolean;
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  useOuvertureAuChargement(fenetre, ouvrirAuChargement);
  const fermer = () => fenetre.current?.close();
  const ouvrir = () => fenetre.current?.showModal();
  useOuvertureExterne(identifiant, ouvrir);

  return (
    <>
      <BoutonDeclencheur declencheur={declencheur} onClick={ouvrir} />
      <dialog
        ref={fenetre}
        id={identifiant}
        aria-labelledby={`${id}-titre`}
        aria-describedby={description ? `${id}-desc` : undefined}
        className={cn(
          CLASSES_DIALOGUE,
          large ? "w-[min(48rem,calc(100vw-2rem))]" : "w-[min(32rem,calc(100vw-2rem))]",
        )}
      >
        <EnteteFenetre id={id} titre={titre} description={description} fermer={fermer} />
        <div className="min-h-0 space-y-4 overflow-y-auto px-7 py-6">{children}</div>
      </dialog>
    </>
  );
}
