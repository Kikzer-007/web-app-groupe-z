import Link from "next/link";
import { cn } from "@/lib/utils";

/** Sous-navigation du menu Mandats : portefeuille et catalogue des prestations. */
export function OngletsMandats({ courant }: { courant: "portefeuille" | "prestations" }) {
  const onglets = [
    { cle: "portefeuille", href: "/mandats", libelle: "Portefeuille" },
    { cle: "prestations", href: "/mandats/prestations", libelle: "Prestations" },
  ] as const;
  return (
    <nav aria-label="Sections des mandats">
      <ul className="flex w-fit flex-wrap gap-1 rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
        {onglets.map((o) => (
          <li key={o.cle}>
            <Link
              href={o.href}
              aria-current={o.cle === courant ? "page" : undefined}
              className={cn(
                "inline-block rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                o.cle === courant
                  ? "bg-(--module-mandats) text-white"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted",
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
