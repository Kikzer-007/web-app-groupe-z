import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ProchaineEtape } from "@/lib/clients/prochaine-etape";

/** Bandeau « Prochaine étape » : ce qu'il faut faire sur la fiche, et le bouton pour le faire. */
export function BandeauProchaineEtape({ etape }: { etape: ProchaineEtape }) {
  return (
    <aside
      aria-label="Prochaine étape"
      className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-5 shadow-[inset_4px_0_0_var(--module-taches),0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5"
    >
      <span
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--module-taches-teinte) text-(--module-taches)"
      >
        <Lightbulb className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-heading text-base font-semibold">
          <span className="text-muted-foreground font-sans text-sm font-normal">
            Prochaine étape :{" "}
          </span>
          {etape.titre}
        </p>
        <p className="text-muted-foreground text-sm">{etape.detail}</p>
      </div>
      {etape.action ? (
        <Link href={etape.action.href} className={buttonVariants({ variant: "outline" })}>
          {etape.action.libelle}
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : null}
    </aside>
  );
}
