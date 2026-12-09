import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  LIBELLES_SOURCE_EVENEMENT,
  LIBELLES_STATUT_DECLENCHEMENT,
  LIBELLES_STATUT_TRAITEMENT,
  LIBELLES_TYPE_EVENEMENT,
  resumerEvenement,
} from "@/lib/regles/evenements";
import type { EvenementCharge } from "@/lib/regles/service";

/** Événements d'un client (ceux que l'entité de l'utilisateur peut voir) et leurs déclenchements. */
export function ListeEvenements({ evenements }: { evenements: readonly EvenementCharge[] }) {
  if (evenements.length === 0) {
    return <p className="text-muted-foreground text-sm">Aucun événement visible pour ce client.</p>;
  }
  return (
    <ol className="divide-border divide-y" aria-label="Événements du client">
      {evenements.map((e) => {
        const ui = ENTITES_UI[e.entiteSource.code];
        return (
          <li key={e.id} className={`border-l-4 py-3 pl-3 ${ui.couleurBordure}`}>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline">{LIBELLES_TYPE_EVENEMENT[e.type]}</Badge>
              <span className="font-medium">
                {resumerEvenement(e.type, (e.donnees ?? {}) as Record<string, unknown>)}
              </span>
              {e.statutTraitement !== "traite" ? (
                <Badge variant={e.statutTraitement === "erreur" ? "destructive" : "secondary"}>
                  {LIBELLES_STATUT_TRAITEMENT[e.statutTraitement]}
                </Badge>
              ) : null}
            </p>
            <p className="text-muted-foreground text-xs">
              {formaterDate(e.survenuLe)} · {LIBELLES_SOURCE_EVENEMENT[e.source]}
              {e.saisiPar ? ` par ${nomCollaborateur(e.saisiPar)}` : ""} · {ui.libelle}
            </p>
            {e.declenchements.length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-xs" aria-label="Règles évaluées">
                {e.declenchements.map((d) => (
                  <li key={d.id}>
                    <span className={d.statut === "cree" ? "font-medium" : "text-muted-foreground"}>
                      {d.regle.libelle}
                    </span>
                    <span className="text-muted-foreground">
                      {" → "}
                      {ENTITES_UI[d.regle.entiteCible.code].libelle} ·{" "}
                      {LIBELLES_STATUT_DECLENCHEMENT[d.statut]}
                      {d.message && d.statut !== "cree" ? ` (${d.message})` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : e.statutTraitement === "traite" ? (
              <p className="text-muted-foreground mt-1 text-xs">
                Aucune règle active pour ce type.
              </p>
            ) : null}
            {e.erreur ? <p className="text-danger mt-1 text-xs">{e.erreur}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}
