import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate } from "@/lib/format";
import { LIBELLES_STATUT_OPPORTUNITE } from "@/lib/opportunites/regles";
import type { Recommandation } from "@/lib/opportunites/service";

/** Mes recommandations à d'autres entités : client, entité, statut, date. Jamais le contenu. */
export function MesRecommandations({ recommandations }: { recommandations: Recommandation[] }) {
  if (recommandations.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Aucune recommandation. Depuis le pipeline, proposez un service d&apos;une autre entité pour
        un de vos clients.
      </p>
    );
  }
  return (
    <ul className="divide-border divide-y" aria-label="Mes recommandations">
      {recommandations.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{r.client}</span>
            <Badge
              variant="outline"
              className={`border-l-2 ${ENTITES_UI[r.entite].couleurBordure}`}
            >
              {ENTITES_UI[r.entite].libelle}
            </Badge>
          </span>
          <span className="flex items-center gap-2">
            <Badge variant={r.statut === "signee" ? "default" : "secondary"}>
              {LIBELLES_STATUT_OPPORTUNITE[r.statut]}
            </Badge>
            <span className="text-muted-foreground text-xs">{formaterDate(r.creeLe)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
