import Link from "next/link";
import type { EntiteCode } from "@/generated/prisma/enums";
import { groupeDe, groupesVisibles } from "@/lib/clients/onglets";
import { LIBELLES_ONGLET, type Onglet } from "@/lib/clients/schema-fiche";
import { cn } from "@/lib/utils";

/**
 * Onglets de la fiche (refonte UX) : 5 groupes en pastilles, puis les
 * sous-sections du groupe ouvert. Liens réels (paramètre d'URL) ; l'onglet et
 * le groupe courants portent aria-current.
 */
export function OngletsFiche({
  clientId,
  courant,
  entites,
}: {
  clientId: string;
  courant: Onglet;
  entites: readonly EntiteCode[];
}) {
  const groupes = groupesVisibles(entites);
  const groupeCourant = groupeDe(courant);
  const ouvert = groupes.find((g) => g.code === groupeCourant);
  // Les services montrent toujours le nom de l'entité ; les autres groupes, dès deux sections.
  const sousOnglets =
    ouvert && (ouvert.code === "services" || ouvert.onglets.length > 1) ? ouvert.onglets : [];
  return (
    <nav aria-label="Sections de la fiche" className="space-y-3">
      <ul className="flex w-fit max-w-full flex-wrap gap-1 rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
        {groupes.map((g) => {
          const actif = g.code === groupeCourant;
          return (
            <li key={g.code}>
              <Link
                href={`/clients/${clientId}?onglet=${g.onglets[0]}`}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "inline-block rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                  actif
                    ? "bg-(--module-clients) text-white"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted",
                )}
              >
                {g.libelle}
              </Link>
            </li>
          );
        })}
      </ul>
      {sousOnglets.length > 0 ? (
        <ul aria-label="Sous-sections" className="border-border flex flex-wrap gap-4 border-b">
          {sousOnglets.map((o) => {
            const actif = o === courant;
            return (
              <li key={o}>
                <Link
                  href={`/clients/${clientId}?onglet=${o}`}
                  aria-current={actif ? "page" : undefined}
                  className={cn(
                    "-mb-px inline-block border-b-2 px-1 pb-2 text-sm font-medium",
                    actif
                      ? "border-(--module-clients) text-(--module-clients)"
                      : "text-muted-foreground hover:text-foreground border-transparent",
                  )}
                >
                  {LIBELLES_ONGLET[o]}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </nav>
  );
}
