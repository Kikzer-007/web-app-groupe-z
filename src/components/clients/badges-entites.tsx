import type { EntiteCode } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { LIBELLES_STATUT_CLIENT_ENTITE } from "@/lib/clients/referentiels";

type Relation = { code: EntiteCode; statut: "souhaite" | "actif" | "termine" };

/**
 * Badges des entités d'un client : couleur de l'entité en bordure, libellé
 * toujours présent, statut de la relation en infobulle et pour les lecteurs
 * d'écran. Une relation terminée est grisée.
 */
export function BadgesEntites({ relations, libelle }: { relations: Relation[]; libelle: string }) {
  const triees = [...relations].sort(
    (a, b) => ORDRE_ENTITES.indexOf(a.code) - ORDRE_ENTITES.indexOf(b.code),
  );
  if (triees.length === 0) {
    return <span className="text-muted-foreground text-xs">—</span>;
  }
  return (
    <ul className="flex flex-wrap gap-1" aria-label={libelle}>
      {triees.map((r) => (
        <li key={r.code}>
          <Badge
            variant="outline"
            className={`border-l-2 ${ENTITES_UI[r.code].couleurBordure} ${r.statut === "termine" ? "opacity-60" : ""}`}
            title={LIBELLES_STATUT_CLIENT_ENTITE[r.statut]}
          >
            {ENTITES_UI[r.code].libelle}
            <span className="sr-only"> ({LIBELLES_STATUT_CLIENT_ENTITE[r.statut]})</span>
          </Badge>
        </li>
      ))}
    </ul>
  );
}
