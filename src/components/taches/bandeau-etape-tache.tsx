import type { ReactNode } from "react";
import { Lightbulb } from "lucide-react";

/**
 * Bandeau « Prochaine étape » de la fiche d'une tâche (refonte UX), sur le
 * modèle de celui de la fiche client, en couleur du module tâches : dit ce
 * qui empêche de terminer (contrôle à quatre yeux) et propose l'action utile.
 */
export function BandeauEtapeTache({
  titre,
  detail,
  action,
}: {
  titre: string;
  detail: string;
  /** Bouton (formulaire) ou lien de l'action principale. */
  action?: ReactNode;
}) {
  return (
    <aside
      aria-label="Prochaine étape"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-(--module-taches)/25 bg-(--module-taches-teinte) p-5"
    >
      <span
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-(--module-taches)"
      >
        <Lightbulb className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-heading text-base font-semibold [overflow-wrap:anywhere]">
          <span className="text-foreground/80 font-sans text-sm font-normal">
            Prochaine étape :{" "}
          </span>
          {titre}
        </p>
        <p className="text-foreground/80 text-sm">{detail}</p>
      </div>
      {action}
    </aside>
  );
}
