import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PastilleModule } from "@/components/ui/module";
import type { MesDepassements } from "@/lib/finances/service";

/**
 * Accueil (FMS lot 3, étape 3.4 ; § 6) : mes mandats, comme responsable,
 * dont le budget de l'année a franchi un seuil. Rien sans mandat concerné.
 */
export function CarteDepassements({
  depassements,
  annee,
}: {
  depassements: MesDepassements;
  annee: number;
}) {
  if (depassements.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-lg">
          <PastilleModule module="gestion">
            <TriangleAlert />
          </PastilleModule>
          Mes mandats en dépassement
        </CardTitle>
        <CardDescription>
          Budget {annee} : heures validées ou valeur du temps au-delà d&apos;un seuil.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {depassements.map((d) => (
            <li key={d.mandat.id} className="flex items-center justify-between gap-3 py-2">
              <Link
                href={`/mandats/${d.mandat.id}?onglet=finances&annee=${annee}`}
                className="hover:underline"
              >
                <span className="font-medium">{d.mandat.numero}</span>
                <span className="text-muted-foreground"> · {d.mandat.client.nom}</span>
              </Link>
              <Badge
                variant={d.seuil === "depassement" ? "destructive" : "outline"}
                className={
                  d.seuil === "depassement"
                    ? undefined
                    : "border-amber-400 bg-amber-50 text-amber-900"
                }
              >
                {d.seuil === "depassement" ? "Dépassé" : "Avertissement"} ·{" "}
                {Math.round(Number(d.part.toString()) * 100)} %
              </Badge>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
