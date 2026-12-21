"use client";

import { useId, useRef, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import {
  BoutonDeclencheur,
  CLASSES_DIALOGUE,
  FermerApresEnvoi,
  type Declencheur,
} from "@/components/ui/fenetre";

/**
 * Action à confirmer (refonte UX) : le bouton n'agit plus en un clic, il ouvre
 * une petite fenêtre qui dit ce qui va se passer et demande de confirmer.
 * Pour les actions irréversibles ou qui coupent un flux (annuler une tâche,
 * terminer un mandat, désactiver une règle…). Des champs (motif, date) peuvent
 * être demandés dans la fenêtre via `children`.
 */
export function Confirmation({
  declencheur,
  titre,
  message,
  action,
  cache,
  children,
  libelleConfirmer,
  libelleEnCours,
  destructif = true,
}: {
  declencheur: Declencheur;
  titre: string;
  message: ReactNode;
  action: (formData: FormData) => void | Promise<void>;
  cache?: ReactNode;
  children?: ReactNode;
  libelleConfirmer: string;
  libelleEnCours?: string;
  destructif?: boolean;
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  const fermer = () => fenetre.current?.close();

  return (
    <>
      <BoutonDeclencheur declencheur={declencheur} onClick={() => fenetre.current?.showModal()} />
      <dialog
        ref={fenetre}
        role="alertdialog"
        aria-labelledby={`${id}-titre`}
        aria-describedby={`${id}-message`}
        className={`${CLASSES_DIALOGUE} w-[min(28rem,calc(100vw-2rem))]`}
      >
        <form action={action} className="space-y-5 p-7">
          {cache}
          <FermerApresEnvoi fermer={fermer} />
          <div className="flex gap-4">
            {destructif ? (
              <span className="bg-danger/10 text-danger grid size-10 shrink-0 place-items-center rounded-full">
                <TriangleAlert className="size-5" aria-hidden="true" />
              </span>
            ) : null}
            <div className="space-y-1.5">
              <h2 id={`${id}-titre`} className="text-lg">
                {titre}
              </h2>
              <div id={`${id}-message`} className="text-muted-foreground text-sm">
                {message}
              </div>
            </div>
          </div>
          {children ? <div className="space-y-4">{children}</div> : null}
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={fermer}>
              Ne rien faire
            </Button>
            <BoutonEnvoi
              variant={destructif ? "destructive" : "default"}
              libelleEnCours={libelleEnCours}
            >
              {libelleConfirmer}
            </BoutonEnvoi>
          </div>
        </form>
      </dialog>
    </>
  );
}
