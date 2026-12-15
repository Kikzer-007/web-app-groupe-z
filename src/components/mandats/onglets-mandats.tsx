import Link from "next/link";
import { cn } from "@/lib/utils";

/** Sous-navigation du menu Mandats : portefeuille et catalogue des prestations. */
export function OngletsMandats({ courant }: { courant: "portefeuille" | "prestations" }) {
  const onglets = [
    { cle: "portefeuille", href: "/mandats", libelle: "Portefeuille" },
    { cle: "prestations", href: "/mandats/prestations", libelle: "Prestations" },
  ] as const;
  return (
    <nav aria-label="Sections des mandats" className="border-border border-b">
      <ul className="-mb-px flex flex-wrap gap-1">
        {onglets.map((o) => (
          <li key={o.cle}>
            <Link
              href={o.href}
              aria-current={o.cle === courant ? "page" : undefined}
              className={cn(
                "inline-block border-b-2 border-transparent px-3 py-2 text-sm font-medium",
                "hover:bg-muted focus-visible:bg-muted rounded-t-md",
                o.cle === courant && "border-b-action text-action",
              )}
            >
              {o.libelle}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
