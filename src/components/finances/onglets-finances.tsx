import Link from "next/link";
import { cn } from "@/lib/utils";

/** Pages du menu Finances internes, selon les droits (FMS lot 3). */
export function OngletsFinances({
  actif,
  permissions,
}: {
  actif: "rentabilite" | "budgets" | "honoraires";
  permissions: readonly string[];
}) {
  const pages = [
    {
      cle: "rentabilite",
      href: "/finances/rentabilite",
      libelle: "Rentabilité",
      perm: "rentabilite.consulter",
    },
    { cle: "budgets", href: "/finances/budgets", libelle: "Budgets", perm: "budget.gerer" },
    {
      cle: "honoraires",
      href: "/finances/honoraires",
      libelle: "Honoraires",
      perm: "honoraire.saisir",
    },
  ].filter((p) => permissions.includes(p.perm));
  if (pages.length < 2) {
    return null;
  }
  return (
    <nav
      aria-label="Finances internes"
      className="flex w-fit gap-1 rounded-full border bg-white p-1"
    >
      {pages.map((p) => (
        <Link
          key={p.cle}
          href={p.href}
          aria-current={p.cle === actif ? "page" : undefined}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium",
            p.cle === actif ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          )}
        >
          {p.libelle}
        </Link>
      ))}
    </nav>
  );
}
