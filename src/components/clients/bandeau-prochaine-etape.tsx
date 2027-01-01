import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ProchaineEtape } from "@/lib/clients/prochaine-etape";

/**
 * Bandeau « Prochaine étape » : ce qu'il faut faire sur la fiche, et le bouton
 * pour le faire. Couleur du module clients, en teinte pleine avec bordure (pas
 * de barre latérale).
 */
export function BandeauProchaineEtape({ etape }: { etape: ProchaineEtape }) {
  return (
    <aside
      aria-label="Prochaine étape"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-(--module-clients)/25 bg-(--module-clients-teinte) p-5"
    >
      <span
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-(--module-clients)"
      >
        <Lightbulb className="size-5" />
      </span>
      <div className="min-w-0 flex-1 break-words">
        <p className="font-heading text-base font-semibold">
          <span className="text-foreground/80 font-sans text-sm font-normal">
            Prochaine étape :{" "}
          </span>
          {etape.titre}
        </p>
        <p className="text-foreground/80 text-sm">{etape.detail}</p>
      </div>
      {etape.action ? (
        <Link
          href={etape.action.href}
          className={buttonVariants({ variant: etape.action.principale ? "default" : "outline" })}
        >
          {etape.action.libelle}
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : null}
    </aside>
  );
}
