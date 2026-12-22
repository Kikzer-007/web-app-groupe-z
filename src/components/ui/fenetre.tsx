"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { cn } from "@/lib/utils";

type Variante = "default" | "outline" | "ghost" | "secondary" | "destructive";
type Taille = "default" | "sm" | "xs" | "icon" | "icon-sm";

export type Declencheur = {
  libelle: string;
  icone?: ReactNode;
  variante?: Variante;
  taille?: Taille;
  /** Bouton icône seule : le libellé devient l'étiquette accessible. */
  iconeSeule?: boolean;
  className?: string;
};

/** Classes communes des fenêtres : `<dialog>` natif, centré, contenu qui défile. */
export const CLASSES_DIALOGUE =
  "m-auto max-h-[calc(100dvh-2rem)] rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:flex open:flex-col";

export function BoutonDeclencheur({
  declencheur,
  onClick,
}: {
  declencheur: Declencheur;
  onClick: () => void;
}) {
  const { libelle, icone, variante = "outline", taille, iconeSeule, className } = declencheur;
  return (
    <Button
      type="button"
      variant={variante}
      size={taille ?? (iconeSeule ? "icon-sm" : "default")}
      onClick={onClick}
      aria-label={iconeSeule ? libelle : undefined}
      title={iconeSeule ? libelle : undefined}
      aria-haspopup="dialog"
      className={className}
    >
      {icone}
      {iconeSeule ? null : libelle}
    </Button>
  );
}

/**
 * Ferme la fenêtre quand l'envoi du formulaire se termine (l'action serveur
 * redirige vers la même page : sans cela, la fenêtre resterait ouverte).
 */
export function FermerApresEnvoi({ fermer }: { fermer: () => void }) {
  const { pending } = useFormStatus();
  const etaitEnCours = useRef(false);
  useEffect(() => {
    if (pending) etaitEnCours.current = true;
    else if (etaitEnCours.current) {
      etaitEnCours.current = false;
      fermer();
    }
  }, [pending, fermer]);
  return null;
}

/** Ouvre la fenêtre au chargement (lien « Ajouter » d'un bandeau, `?ajouter=…`). */
export function useOuvertureAuChargement(
  fenetre: React.RefObject<HTMLDialogElement | null>,
  ouvrir: boolean | undefined,
  avant?: () => void,
) {
  useEffect(() => {
    if (ouvrir && fenetre.current && !fenetre.current.open) {
      avant?.();
      fenetre.current.showModal();
    }
    // Une seule fois au montage : les changements suivants viennent de l'utilisateur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/**
 * Fenêtre d'ajout ou de modification (refonte UX) : un bouton « + … » ouvre un
 * formulaire dans une fenêtre au lieu d'un bloc toujours ouvert dans la page.
 * Fenêtre native (`<dialog>`) : Échap ferme, le focus reste dedans. Le
 * formulaire part vers l'action serveur ; la fenêtre se ferme à la fin de l'envoi.
 */
export function Fenetre({
  declencheur,
  titre,
  description,
  action,
  cache,
  children,
  libelleValider,
  libelleEnCours,
  ouvrirAuChargement,
  large = false,
  destructif = false,
}: {
  declencheur: Declencheur;
  titre: string;
  description?: ReactNode;
  action: (formData: FormData) => void | Promise<void>;
  /** Champs cachés (identifiants) envoyés avec le formulaire. */
  cache?: ReactNode;
  children: ReactNode;
  libelleValider: string;
  libelleEnCours?: string;
  ouvrirAuChargement?: boolean;
  large?: boolean;
  destructif?: boolean;
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  const formulaire = useRef<HTMLFormElement>(null);
  useOuvertureAuChargement(fenetre, ouvrirAuChargement);

  function ouvrir() {
    formulaire.current?.reset();
    fenetre.current?.showModal();
  }
  function fermer() {
    fenetre.current?.close();
  }

  return (
    <>
      <BoutonDeclencheur declencheur={declencheur} onClick={ouvrir} />
      <dialog
        ref={fenetre}
        aria-labelledby={`${id}-titre`}
        aria-describedby={description ? `${id}-desc` : undefined}
        className={cn(
          CLASSES_DIALOGUE,
          large ? "w-[min(44rem,calc(100vw-2rem))]" : "w-[min(32rem,calc(100vw-2rem))]",
        )}
      >
        <form ref={formulaire} action={action} className="flex min-h-0 flex-col">
          {cache}
          <FermerApresEnvoi fermer={fermer} />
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
          <div className="border-border flex items-center justify-end gap-3 border-t px-7 py-4">
            <Button type="button" variant="outline" onClick={fermer}>
              Annuler
            </Button>
            <BoutonEnvoi
              libelleEnCours={libelleEnCours}
              variant={destructif ? "destructive" : "default"}
            >
              {libelleValider}
            </BoutonEnvoi>
          </div>
        </form>
      </dialog>
    </>
  );
}
