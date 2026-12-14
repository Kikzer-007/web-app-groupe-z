"use client";

import { useId, useState, type ReactNode } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Ligne compacte du dossier permanent : le contenu, des actions en pictos et
 * un crayon qui ouvre le formulaire d'édition sous la ligne. Le formulaire se
 * referme à l'envoi (la page revient avec le message de la Server Action).
 */
export function LigneRepliable({
  contenu,
  actions,
  edition,
  libelleModifier,
  className,
  icone = "crayon",
}: {
  contenu: ReactNode;
  actions?: ReactNode;
  edition?: ReactNode;
  libelleModifier: string;
  className?: string;
  icone?: "crayon" | "plus";
}) {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{contenu}</div>
        <div className="flex shrink-0 items-center gap-0.5">
          {actions}
          {edition ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-expanded={ouvert}
              aria-controls={id}
              aria-label={ouvert ? `Fermer : ${libelleModifier}` : libelleModifier}
              title={ouvert ? "Fermer" : libelleModifier}
              onClick={() => setOuvert((o) => !o)}
            >
              {ouvert ? (
                <X aria-hidden="true" />
              ) : icone === "plus" ? (
                <Plus aria-hidden="true" />
              ) : (
                <Pencil aria-hidden="true" />
              )}
            </Button>
          ) : null}
        </div>
      </div>
      {edition && ouvert ? (
        <div
          id={id}
          className="bg-muted/40 mt-2 rounded-lg p-3"
          onSubmit={() => requestAnimationFrame(() => setOuvert(false))}
        >
          {edition}
        </div>
      ) : null}
    </div>
  );
}

/** Bouton picto qui demande confirmation avant d'envoyer son formulaire (suppression). */
export function BoutonConfirme({
  libelle,
  question,
  children,
}: {
  libelle: string;
  question: string;
  children: ReactNode;
}) {
  return (
    <Button
      type="submit"
      variant="ghost"
      size="icon-xs"
      aria-label={libelle}
      title={libelle}
      className="hover:text-danger"
      onClick={(e) => {
        if (!window.confirm(question)) {
          e.preventDefault();
        }
      }}
    >
      {children}
    </Button>
  );
}
