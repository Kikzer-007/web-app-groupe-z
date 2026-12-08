import Link from "next/link";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_ONGLET, ONGLETS, type Onglet } from "@/lib/clients/schema-fiche";
import { cn } from "@/lib/utils";

const COULEUR: Record<EntiteCode, string> = {
  courtage: "border-b-courtage text-courtage",
  fiduciaire: "border-b-fiduciaire text-fiduciaire",
  informatique: "border-b-informatique text-informatique",
};

/** Onglets de la fiche : liens réels (paramètre d'URL), l'onglet courant porte aria-current. */
export function OngletsFiche({
  clientId,
  courant,
  entites,
}: {
  clientId: string;
  courant: Onglet;
  entites: readonly EntiteCode[];
}) {
  const visibles = ONGLETS.filter((o) => !(o in ENTITES_UI) || entites.includes(o as EntiteCode));
  return (
    <nav aria-label="Sections de la fiche" className="border-border border-b">
      <ul className="-mb-px flex flex-wrap gap-1">
        {visibles.map((o) => {
          const actif = o === courant;
          const entite = o in ENTITES_UI ? (o as EntiteCode) : null;
          return (
            <li key={o}>
              <Link
                href={`/clients/${clientId}?onglet=${o}`}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "inline-block border-b-2 border-transparent px-3 py-2 text-sm font-medium",
                  "hover:bg-muted focus-visible:bg-muted rounded-t-md",
                  actif && (entite ? COULEUR[entite] : "border-b-action text-action"),
                )}
              >
                {LIBELLES_ONGLET[o]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
