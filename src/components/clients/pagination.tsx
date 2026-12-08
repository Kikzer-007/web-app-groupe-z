import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PAR_PAGE, urlListe, type ParametresListe } from "@/lib/clients/recherche";
import { cn } from "@/lib/utils";

/** Pagination de la liste : liens réels, état courant annoncé. */
export function Pagination({
  params,
  total,
  pages,
}: {
  params: ParametresListe;
  total: number;
  pages: number;
}) {
  const page = Math.min(params.page, pages);
  const debut = total === 0 ? 0 : (page - 1) * PAR_PAGE + 1;
  const fin = Math.min(page * PAR_PAGE, total);
  const lien = (p: number, libelle: string, Icone: typeof ChevronLeft, desactive: boolean) =>
    desactive ? (
      <span
        aria-disabled="true"
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "pointer-events-none opacity-50",
        )}
      >
        <Icone aria-hidden="true" />
        {libelle}
      </span>
    ) : (
      <Link
        href={urlListe(params, { page: p })}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        <Icone aria-hidden="true" />
        {libelle}
      </Link>
    );
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <p className="text-muted-foreground" aria-live="polite">
        {total === 0
          ? "Aucun client"
          : `${debut}–${fin} sur ${total} client${total > 1 ? "s" : ""} · page ${page} sur ${pages}`}
      </p>
      <div className="flex gap-2">
        {lien(page - 1, "Précédente", ChevronLeft, page <= 1)}
        {lien(page + 1, "Suivante", ChevronRight, page >= pages)}
      </div>
    </nav>
  );
}
