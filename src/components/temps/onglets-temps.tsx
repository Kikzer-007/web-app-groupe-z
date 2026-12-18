import Link from "next/link";
import { cn } from "@/lib/utils";

/** Onglets du module Temps : Ma semaine, À valider, Mois (direction). */
export function OngletsTemps({
  actif,
  verrouillage,
}: {
  actif: "semaine" | "validation" | "mois";
  verrouillage: boolean;
}) {
  const onglets = [
    { cle: "semaine", href: "/temps", libelle: "Ma semaine" },
    { cle: "validation", href: "/temps/validation", libelle: "À valider" },
    ...(verrouillage ? [{ cle: "mois", href: "/temps/mois", libelle: "Mois et export" }] : []),
  ] as const;
  return (
    <nav aria-label="Temps" className="border-border flex gap-1 border-b">
      {onglets.map((o) => (
        <Link
          key={o.cle}
          href={o.href}
          aria-current={o.cle === actif ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
            o.cle === actif
              ? "border-(--module-taches) text-(--module-taches)"
              : "text-muted-foreground hover:text-foreground border-transparent",
          )}
        >
          {o.libelle}
        </Link>
      ))}
    </nav>
  );
}
