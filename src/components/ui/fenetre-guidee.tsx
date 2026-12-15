"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EtapeGuidee = {
  titre: string;
  explication?: string;
  contenu: ReactNode;
};

/**
 * Fenêtre guidée (refonte UX) : un formulaire découpé en étapes, une question
 * à la fois, avec la progression visible. Tous les champs restent dans le même
 * formulaire (envoyé d'un coup à l'action serveur) ; « Continuer » vérifie les
 * champs de l'étape avant d'avancer. Fenêtre native (<dialog>) : Échap ferme,
 * le focus reste dedans.
 */
export function FenetreGuidee({
  libelleOuvrir,
  iconeOuvrir,
  titre,
  etapes,
  action,
  cache,
  libelleValider,
  varianteOuvrir = "outline",
}: {
  libelleOuvrir: string;
  iconeOuvrir?: ReactNode;
  titre: string;
  etapes: EtapeGuidee[];
  action: (formData: FormData) => void | Promise<void>;
  /** Champs cachés (identifiants) envoyés avec le formulaire. */
  cache?: ReactNode;
  libelleValider: string;
  varianteOuvrir?: "outline" | "default";
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  const corps = useRef<HTMLDivElement>(null);
  const [pas, setPas] = useState(0);
  const dernier = pas === etapes.length - 1;

  function ouvrir() {
    setPas(0);
    fenetre.current?.showModal();
  }
  function fermer() {
    fenetre.current?.close();
  }
  /** Vérifie les champs de l'étape visible ; montre le premier message d'erreur. */
  function etapeValide(): boolean {
    const champs = corps.current?.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(`[data-etape="${pas}"] input, [data-etape="${pas}"] select, [data-etape="${pas}"] textarea`);
    return [...(champs ?? [])].every((c) => c.reportValidity());
  }

  return (
    <>
      <Button type="button" variant={varianteOuvrir} onClick={ouvrir}>
        {iconeOuvrir}
        {libelleOuvrir}
      </Button>
      <dialog
        ref={fenetre}
        aria-labelledby={`${id}-titre`}
        className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
      >
        <form action={action} className="space-y-6 p-7">
          {cache}
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-(--module-clients)">
                Étape {pas + 1} sur {etapes.length}
              </p>
              <h2 id={`${id}-titre`} className="mt-1 text-xl">
                {titre} · {etapes[pas]!.titre}
              </h2>
              {etapes[pas]!.explication ? (
                <p className="text-muted-foreground mt-1 text-sm">{etapes[pas]!.explication}</p>
              ) : null}
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={fermer} aria-label="Fermer">
              <X aria-hidden="true" />
            </Button>
          </div>
          <div className="flex gap-1.5" aria-hidden="true">
            {etapes.map((e, i) => (
              <span
                key={e.titre}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  i <= pas ? "bg-(--module-clients)" : "bg-muted",
                )}
              />
            ))}
          </div>
          <div ref={corps}>
            {etapes.map((e, i) => (
              <div key={e.titre} data-etape={i} hidden={i !== pas} className="space-y-4">
                {e.contenu}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3">
            {pas === 0 ? (
              <Button type="button" variant="outline" onClick={fermer}>
                Annuler
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => setPas(pas - 1)}>
                <ArrowLeft aria-hidden="true" />
                Retour
              </Button>
            )}
            {/* Clés distinctes : sans elles, React réutiliserait le bouton « Continuer »
                devenu « submit » pendant le clic, et le formulaire partirait trop tôt. */}
            {dernier ? (
              <Button
                key="valider"
                type="submit"
                className="bg-(--module-clients) hover:bg-(--module-clients)"
              >
                {libelleValider}
              </Button>
            ) : (
              <Button
                key="continuer"
                type="button"
                className="bg-(--module-clients) hover:bg-(--module-clients)"
                onClick={() => {
                  if (etapeValide()) setPas(pas + 1);
                }}
              >
                Continuer
                <ArrowRight aria-hidden="true" />
              </Button>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
