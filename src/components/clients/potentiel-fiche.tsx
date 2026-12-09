import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_STATUT_OPPORTUNITE } from "@/lib/opportunites/regles";
import type { Potentiel } from "@/lib/potentiel/score";
import { LIBELLES_NIVEAU } from "@/lib/potentiel/score";

type Opportunite = {
  id: string;
  titre: string;
  service: string;
  statut: "detectee" | "proposee" | "offre_en_cours" | "signee" | "perdue";
  entite: { code: "courtage" | "fiduciaire" | "informatique" };
};

/**
 * Pastille « Potentiel groupe : n / m » de l'en-tête de la fiche et son
 * panneau (`<details>`, sans JavaScript) : services détenus par entité,
 * services manquants pertinents, opportunités ouvertes.
 */
export function PotentielFiche({
  potentiel,
  opportunites,
  peutVoirPipeline,
}: {
  potentiel: Potentiel;
  opportunites: readonly Opportunite[];
  peutVoirPipeline: boolean;
}) {
  const parEntite = (liste: Potentiel["detenus"]) =>
    (["courtage", "fiduciaire", "informatique"] as const)
      .map((code) => ({ code, services: liste.filter((s) => s.entite === code) }))
      .filter((e) => e.services.length > 0);
  return (
    <details className="group text-sm">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <Badge
          variant={potentiel.niveau === "eleve" ? "default" : "secondary"}
          title={LIBELLES_NIVEAU[potentiel.niveau]}
        >
          {potentiel.libelle}
        </Badge>
        <span className="text-muted-foreground text-xs underline group-open:hidden">détail</span>
        <span className="text-muted-foreground hidden text-xs underline group-open:inline">
          replier
        </span>
      </summary>
      <div className="border-border mt-3 grid gap-4 rounded-lg border p-3 md:grid-cols-3">
        <section aria-labelledby="potentiel-detenus">
          <h2
            id="potentiel-detenus"
            className="text-muted-foreground text-xs font-semibold uppercase"
          >
            Services détenus
          </h2>
          {potentiel.detenus.length === 0 ? (
            <p className="text-muted-foreground">Aucun service actif.</p>
          ) : (
            <ul className="mt-1 space-y-1" aria-label="Services détenus">
              {parEntite(potentiel.detenus).map((e) => (
                <li key={e.code}>
                  <span className={`font-medium ${ENTITES_UI[e.code].couleurTexte}`}>
                    {ENTITES_UI[e.code].libelle}
                  </span>
                  {" : "}
                  {e.services.map((s) => s.libelle).join(", ")}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="potentiel-manquants">
          <h2
            id="potentiel-manquants"
            className="text-muted-foreground text-xs font-semibold uppercase"
          >
            Services manquants pertinents
          </h2>
          {potentiel.manquants.length === 0 ? (
            <p className="text-muted-foreground">
              Rien à proposer : tous les services pertinents sont en place.
            </p>
          ) : (
            <ul className="mt-1 space-y-1" aria-label="Services manquants">
              {parEntite(potentiel.manquants).map((e) => (
                <li key={e.code}>
                  <span className={`font-medium ${ENTITES_UI[e.code].couleurTexte}`}>
                    {ENTITES_UI[e.code].libelle}
                  </span>
                  {" : "}
                  {e.services.map((s, i) => (
                    <span key={s.code}>
                      {i > 0 ? ", " : ""}
                      {s.libelle}
                      {s.pertinence < 1 ? " (secondaire)" : ""}
                      {s.enCours ? " (opportunité ouverte)" : ""}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="potentiel-opportunites">
          <h2
            id="potentiel-opportunites"
            className="text-muted-foreground text-xs font-semibold uppercase"
          >
            Opportunités ouvertes
          </h2>
          {opportunites.length === 0 ? (
            <p className="text-muted-foreground">Aucune opportunité ouverte visible.</p>
          ) : (
            <ul className="mt-1 space-y-1" aria-label="Opportunités ouvertes">
              {opportunites.map((o) => (
                <li key={o.id}>
                  <span className={`font-medium ${ENTITES_UI[o.entite.code].couleurTexte}`}>
                    {ENTITES_UI[o.entite.code].libelle}
                  </span>
                  {" : "}
                  {peutVoirPipeline ? (
                    <Link href="/pipeline" className="underline">
                      {o.titre}
                    </Link>
                  ) : (
                    o.titre
                  )}{" "}
                  <span className="text-muted-foreground">
                    ({LIBELLES_STATUT_OPPORTUNITE[o.statut]})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </details>
  );
}
