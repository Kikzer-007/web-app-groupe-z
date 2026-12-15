import { Check } from "lucide-react";
import type { StatutMandat } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

const ETAPES = [
  { code: "en_preparation", libelle: "En préparation" },
  { code: "actif", libelle: "Actif" },
  { code: "termine", libelle: "Terminé" },
] as const;

/** Rang du statut sur le parcours : suspendu et en résiliation restent à l'étape « Actif ». */
function rang(statut: StatutMandat): number {
  if (statut === "en_preparation") return 0;
  if (statut === "termine") return 2;
  return 1;
}

/**
 * Parcours du mandat (refonte UX) : en préparation → actif → terminé. Purement
 * visuel ; le statut exact (suspendu, en résiliation) reste affiché dans le titre.
 */
export function ParcoursMandat({ statut }: { statut: StatutMandat }) {
  const ici = rang(statut);
  return (
    <ol aria-label="Parcours du mandat" className="flex items-center">
      {ETAPES.map((e, i) => (
        <li key={e.code} className={cn("flex items-center", i < ETAPES.length - 1 && "flex-1")}>
          <span
            className={cn(
              "flex items-center gap-2.5 text-sm font-medium",
              i > ici && "text-muted-foreground",
            )}
            aria-current={i === ici ? "step" : undefined}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
                i < ici || (i === ici && statut === "termine")
                  ? "bg-(--module-mandats) text-white"
                  : i === ici
                    ? "bg-white text-(--module-mandats) ring-2 ring-(--module-mandats)"
                    : "bg-muted",
              )}
            >
              {i < ici || (i === ici && statut === "termine") ? (
                <Check className="size-4" />
              ) : (
                i + 1
              )}
            </span>
            {e.libelle}
          </span>
          {i < ETAPES.length - 1 ? (
            <span
              aria-hidden="true"
              className={cn(
                "mx-4 h-0.5 min-w-8 flex-1 rounded-full",
                i < ici ? "bg-(--module-mandats)" : "bg-muted",
              )}
            />
          ) : null}
        </li>
      ))}
    </ol>
  );
}
