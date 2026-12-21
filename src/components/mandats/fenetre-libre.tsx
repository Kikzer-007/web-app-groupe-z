"use client";

import { useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BoutonDeclencheur,
  CLASSES_DIALOGUE,
  useOuvertureAuChargement,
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
  declencheur,
  titre,
  description,
  children,
  ouvrirAuChargement,
  large = false,
}: {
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

  return (
    <>
      <BoutonDeclencheur declencheur={declencheur} onClick={() => fenetre.current?.showModal()} />
      <dialog
        ref={fenetre}
        aria-labelledby={`${id}-titre`}
        aria-describedby={description ? `${id}-desc` : undefined}
        className={cn(
          CLASSES_DIALOGUE,
          large ? "w-[min(48rem,calc(100vw-2rem))]" : "w-[min(32rem,calc(100vw-2rem))]",
        )}
      >
        <div className="flex items-start justify-between gap-4 px-7 pt-7">
          <div>
            <h2 id={`${id}-titre`} className="text-xl">
              {titre}
            </h2>
            {description ? (
              <p id={`${id}-desc`} className="text-muted-foreground mt-1 text-sm">
                {description}
              </p>
            ) : null}
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={fermer} aria-label="Fermer">
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto px-7 py-6">{children}</div>
      </dialog>
    </>
  );
}
