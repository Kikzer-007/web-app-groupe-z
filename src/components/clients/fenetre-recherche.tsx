"use client";

import { useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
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
 * Fenêtre de recherche (refonte UX) : contient un formulaire de recherche en
 * GET et ses résultats, chacun avec son propre formulaire d'action. Pas de
 * formulaire englobant (les formulaires ne s'imbriquent pas). La recherche
 * recharge la page : la fenêtre se rouvre alors d'elle-même
 * (`ouvrirAuChargement`). Donner une `key` liée à la recherche côté appelant
 * pour qu'elle se referme quand la recherche disparaît de l'adresse (après
 * l'action).
 */
export function FenetreRecherche({
  id: identifiant,
  declencheur,
  titre,
  description,
  ouvrirAuChargement,
  children,
}: {
  /** Identifiant pour l'ouvrir d'ailleurs avec `ouvrirFenetre(id)`. */
  id?: string;
  declencheur: Declencheur;
  titre: string;
  description?: ReactNode;
  ouvrirAuChargement?: boolean;
  children: ReactNode;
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
        className={cn(CLASSES_DIALOGUE, "w-[min(40rem,calc(100vw-2rem))]")}
      >
        <EnteteFenetre id={id} titre={titre} description={description} fermer={fermer} />
        <div className="min-h-0 space-y-4 overflow-y-auto px-7 py-6">{children}</div>
        <div className="border-border flex justify-end border-t px-7 py-4">
          <Button type="button" variant="outline" onClick={fermer}>
            Fermer
          </Button>
        </div>
      </dialog>
    </>
  );
}
