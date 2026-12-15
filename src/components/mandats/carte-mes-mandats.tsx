import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { chargerMesMandats } from "@/lib/mandats/service";
import { STATUTS_A_SURVEILLER } from "@/lib/mandats/portefeuille";
import { LIBELLES_ROLE_MEMBRE, LIBELLES_STATUT_MANDAT } from "@/lib/mandats/regles";

type MesMandats = Awaited<ReturnType<typeof chargerMesMandats>>;

/**
 * Accueil (FMS lot 1, étape 1.5, écran 6) : mandats dont je suis membre ;
 * ceux à surveiller (en préparation, en résiliation) sont listés.
 */
export function CarteMesMandats({ mandats }: { mandats: MesMandats }) {
  const aSurveiller = mandats.filter((m) => STATUTS_A_SURVEILLER.includes(m.statut));
  const responsable = mandats.filter((m) => m.membres.some((e) => e.role === "responsable"));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Mes mandats</CardTitle>
        <CardDescription>
          {mandats.length === 0
            ? "Vous ne faites partie de l'équipe d'aucun mandat en cours."
            : `${mandats.length} mandat${mandats.length > 1 ? "s" : ""} en cours, dont ${responsable.length} comme responsable.`}{" "}
          <Link href="/mandats" className="underline">
            Mon portefeuille
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {aSurveiller.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun mandat à surveiller.</p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Mandats à surveiller">
            {aSurveiller.slice(0, 8).map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="flex items-center gap-3">
                  <Link href={`/mandats/${m.id}`} className="font-mono text-xs underline">
                    {m.numero}
                  </Link>
                  <span className="font-medium">{m.client.nom}</span>
                  {m.membres[0] ? (
                    <span className="text-muted-foreground text-xs">
                      {LIBELLES_ROLE_MEMBRE[m.membres[0].role].toLowerCase()}
                    </span>
                  ) : null}
                </span>
                <Badge variant={m.statut === "en_resiliation" ? "destructive" : "outline"}>
                  {LIBELLES_STATUT_MANDAT[m.statut]}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
