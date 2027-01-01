"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import {
  AIDE_SAISIE_CONSERVEE,
  BoutonDeclencheur,
  CLASSES_DIALOGUE,
  ErreurEnvoi,
  FermerApresEnvoi,
  useOuvertureAuChargement,
  useOuvertureExterne,
  useSuiviEnvoi,
  type Declencheur,
} from "@/components/ui/fenetre";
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
 * le focus reste dedans ; elle se ferme à la fin de l'envoi s'il a réussi.
 * S'il a échoué (`?erreur=`), elle reste ouverte avec la saisie, le message
 * d'erreur, et revient à la première étape dont un champ est invalide.
 */
export function FenetreGuidee({
  id: identifiant,
  libelleOuvrir,
  iconeOuvrir,
  declencheur,
  titre,
  etapes,
  action,
  cache,
  libelleValider,
  libelleEnCours,
  varianteOuvrir = "outline",
  couleur = "var(--module-clients)",
  ouvrirAuChargement,
}: {
  /** Identifiant pour l'ouvrir d'ailleurs avec `ouvrirFenetre(id)`. */
  id?: string;
  libelleOuvrir?: string;
  iconeOuvrir?: ReactNode;
  /** Remplace libelleOuvrir / iconeOuvrir / varianteOuvrir. */
  declencheur?: Declencheur;
  titre: string;
  etapes: EtapeGuidee[];
  action: (formData: FormData) => void | Promise<void>;
  /** Champs cachés (identifiants) envoyés avec le formulaire. */
  cache?: ReactNode;
  libelleValider: string;
  libelleEnCours?: string;
  varianteOuvrir?: "outline" | "default";
  /** Couleur du module (barre de progression), en valeur CSS. */
  couleur?: string;
  ouvrirAuChargement?: boolean;
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  const corps = useRef<HTMLDivElement>(null);
  const formulaire = useRef<HTMLFormElement>(null);
  const [pas, setPas] = useState(0);
  const dernier = pas === etapes.length - 1;
  const suivi = useSuiviEnvoi({
    fenetre,
    formulaire,
    titre,
    // Après un refus : revenir à la première étape dont un champ est invalide,
    // sinon rester sur la dernière.
    apresEchec: () => {
      const invalide = etapes.findIndex((_, i) => champsEtape(i).some((c) => !c.checkValidity()));
      setPas(invalide >= 0 ? invalide : etapes.length - 1);
    },
  });
  useOuvertureAuChargement(fenetre, ouvrirAuChargement);

  function ouvrir() {
    setPas(0);
    suivi.effacer();
    formulaire.current?.reset();
    fenetre.current?.showModal();
  }
  useOuvertureExterne(identifiant, ouvrir);
  function fermer() {
    fenetre.current?.close();
  }
  function champsEtape(i: number) {
    return [
      ...(corps.current?.querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >(`[data-etape="${i}"] input, [data-etape="${i}"] select, [data-etape="${i}"] textarea`) ??
        []),
    ];
  }
  /** Vérifie les champs de l'étape visible ; montre le premier message d'erreur. */
  function etapeValide(): boolean {
    return champsEtape(pas).every((c) => c.reportValidity());
  }

  const leDeclencheur: Declencheur = declencheur ?? {
    libelle: libelleOuvrir ?? titre,
    icone: iconeOuvrir,
    variante: varianteOuvrir,
  };

  return (
    <>
      <BoutonDeclencheur declencheur={leDeclencheur} onClick={ouvrir} />
      <dialog
        ref={fenetre}
        id={identifiant}
        aria-labelledby={`${id}-titre`}
        className={cn(CLASSES_DIALOGUE, "w-[min(36rem,calc(100vw-2rem))]")}
      >
        <form
          ref={formulaire}
          action={action}
          onSubmit={suivi.surEnvoi}
          className="flex min-h-0 flex-col"
        >
          {cache}
          <FermerApresEnvoi fermer={suivi.terminer} />
          <div className="space-y-5 px-7 pt-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-muted-foreground text-sm font-medium">
                  Étape {pas + 1} sur {etapes.length}
                </p>
                <h2 id={`${id}-titre`} className="mt-1 text-xl">
                  {titre} · {etapes[pas]!.titre}
                </h2>
                {etapes[pas]!.explication ? (
                  <p className="text-muted-foreground mt-1 text-sm">{etapes[pas]!.explication}</p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={fermer}
                aria-label="Fermer"
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <div className="flex gap-1.5" aria-hidden="true">
              {etapes.map((e, i) => (
                <span
                  key={e.titre}
                  className={cn("h-1.5 flex-1 rounded-full", i <= pas ? "" : "bg-muted")}
                  style={i <= pas ? { backgroundColor: couleur } : undefined}
                />
              ))}
            </div>
          </div>
          <div ref={corps} className="min-h-0 overflow-y-auto px-7 py-6">
            {etapes.map((e, i) => (
              <div key={e.titre} data-etape={i} hidden={i !== pas} className="space-y-4">
                {e.contenu}
              </div>
            ))}
          </div>
          <ErreurEnvoi erreur={suivi.erreur} aide={AIDE_SAISIE_CONSERVEE} className="mx-7 mb-4" />
          <div className="border-border flex items-center justify-between gap-3 border-t px-7 py-4">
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
              <BoutonEnvoi key="valider" libelleEnCours={libelleEnCours}>
                {libelleValider}
              </BoutonEnvoi>
            ) : (
              <Button
                key="continuer"
                type="button"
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
