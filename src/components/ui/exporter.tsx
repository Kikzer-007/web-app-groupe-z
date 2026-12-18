import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Lien d'export : la route, les filtres de l'écran et le format. */
export function lienExport(
  route: string,
  parametres: URLSearchParams | Record<string, string | undefined> = {},
  format: "csv" | "xlsx" = "csv",
): string {
  const p = new URLSearchParams(
    parametres instanceof URLSearchParams
      ? parametres
      : Object.entries(parametres).filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  p.delete("page");
  p.delete("format");
  if (format === "xlsx") p.set("format", "xlsx");
  const requete = p.toString();
  return requete ? `${route}?${requete}` : route;
}

/**
 * Menu « Exporter » commun (FMS lot 2, étape 2.0) : CSV ou Excel, avec les
 * filtres de l'écran. Sans JavaScript (`<details>`). Le serveur vérifie la
 * permission et journalise l'export ; l'écran n'affiche le menu qu'à ceux qui
 * ont la permission.
 */
export function Exporter({
  route,
  parametres,
  libelle = "Exporter",
  description,
  className,
}: {
  route: string;
  parametres?: URLSearchParams | Record<string, string | undefined>;
  libelle?: string;
  /** Précision sous les liens (ex. « Les 5000 premières lignes »). */
  description?: string;
  className?: string;
}) {
  return (
    <details className={cn("group relative", className)}>
      <summary
        className={cn(
          buttonVariants({ variant: "outline", className: "bg-white" }),
          "cursor-pointer list-none [&::-webkit-details-marker]:hidden",
        )}
      >
        <Download aria-hidden="true" />
        {libelle}
        <ChevronDown aria-hidden="true" className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border bg-white p-1.5 shadow-lg">
        <ul aria-label="Formats d'export" className="space-y-0.5">
          <li>
            <a
              href={lienExport(route, parametres, "xlsx")}
              className="hover:bg-muted flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm"
            >
              <FileSpreadsheet aria-hidden="true" className="size-4 text-emerald-700" />
              <span>
                Excel <span className="text-muted-foreground">(.xlsx)</span>
              </span>
            </a>
          </li>
          <li>
            <a
              href={lienExport(route, parametres, "csv")}
              className="hover:bg-muted flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm"
            >
              <FileText aria-hidden="true" className="size-4" />
              <span>
                CSV <span className="text-muted-foreground">(point-virgule)</span>
              </span>
            </a>
          </li>
        </ul>
        <p className="text-muted-foreground border-t px-3 pt-2 pb-1.5 text-xs">
          {description ?? "Avec les filtres affichés. L'export est journalisé."}
        </p>
      </div>
    </details>
  );
}
