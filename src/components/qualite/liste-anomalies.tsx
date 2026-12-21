import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formaterDate } from "@/lib/format";
import { LIBELLES_GRAVITE, LIBELLES_STATUT_ANOMALIE } from "@/lib/qualite/regles";
import type { GraviteAnomalie, StatutAnomalie } from "@/generated/prisma/enums";

export type AnomalieAffichee = {
  id: string;
  gravite: GraviteAnomalie;
  statut: StatutAnomalie;
  description: string | null;
  traiteeLe: Date | null;
  cause: { libelle: string };
  controlePoint: { libelle: string } | null;
};

/**
 * Anomalies d'un contrôle (FMS lot 5, étape 5.1) : cause, gravité, point,
 * statut ; « Corrigée » ou « Acceptée » pour qui peut les traiter.
 */
export function ListeAnomalies({
  anomalies,
  peutTraiter,
  chemin,
  action,
}: {
  anomalies: readonly AnomalieAffichee[];
  peutTraiter: boolean;
  chemin: string;
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <ul className="mt-2 space-y-1.5" aria-label="Anomalies">
      {anomalies.map((a) => (
        <li key={a.id} className="space-y-1">
          <p>
            <Badge variant={a.gravite === "majeure" ? "destructive" : "secondary"}>
              {LIBELLES_GRAVITE[a.gravite]}
            </Badge>{" "}
            <span className="font-medium">{a.cause.libelle}</span>
            {a.controlePoint ? ` — ${a.controlePoint.libelle}` : null}
            {" · "}
            {LIBELLES_STATUT_ANOMALIE[a.statut]}
            {a.traiteeLe ? ` le ${formaterDate(a.traiteeLe)}` : null}
          </p>
          {a.description ? <p className="whitespace-pre-line">{a.description}</p> : null}
          {peutTraiter && a.statut === "ouverte" ? (
            <form action={action} className="flex flex-wrap gap-2">
              <input type="hidden" name="retour" value={chemin} />
              <input type="hidden" name="anomalieId" value={a.id} />
              <Button type="submit" name="statut" value="corrigee" size="sm" variant="outline">
                Corrigée
              </Button>
              <Button type="submit" name="statut" value="acceptee" size="sm" variant="ghost">
                Acceptée telle quelle
              </Button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
