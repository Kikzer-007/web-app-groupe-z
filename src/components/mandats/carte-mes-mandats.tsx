import Link from "next/link";
import { ArrowRight, Briefcase } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PastilleModule } from "@/components/ui/module";
import type { chargerMesMandats } from "@/lib/mandats/service";
import { aCompleter, STATUTS_A_SURVEILLER } from "@/lib/mandats/portefeuille";
import { LIBELLES_ROLE_MEMBRE, LIBELLES_STATUT_MANDAT } from "@/lib/mandats/regles";

type MesMandats = Awaited<ReturnType<typeof chargerMesMandats>>;

/**
 * Accueil (FMS lot 1, étape 1.5, écran 6) : mandats dont je suis membre ;
 * ceux à surveiller (en préparation, en résiliation) sont listés.
 */
export function CarteMesMandats({ mandats }: { mandats: MesMandats }) {
  const aSurveiller = mandats.filter((m) => STATUTS_A_SURVEILLER.includes(m.statut));
  const responsable = mandats.filter((m) => m.membres.some((e) => e.role === "responsable"));
  const incomplets = responsable.filter((m) => aCompleter(m).length > 0).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-lg">
          <PastilleModule module="mandats">
            <Briefcase />
          </PastilleModule>
          Mes mandats
        </CardTitle>
        <CardDescription>
          {mandats.length === 0
            ? "Vous ne faites partie de l'équipe d'aucun mandat en cours."
            : `${mandats.length} mandat${mandats.length > 1 ? "s" : ""} en cours, dont ${responsable.length} comme responsable.`}{" "}
          <Link href="/mandats" className="underline">
            Voir le portefeuille
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {incomplets > 0 ? (
          <div className="space-y-3 rounded-xl bg-(--module-mandats-teinte) p-4">
            <p className="text-sm">
              <span className="font-medium">
                {incomplets} mandat{incomplets > 1 ? "s" : ""} à compléter
              </span>{" "}
              <span className="text-muted-foreground">
                dont vous êtes responsable : facturation, TVA, logiciels ou assurances.
              </span>
            </p>
            <Link
              href="/mandats?incomplets=1"
              className={buttonVariants({
                size: "sm",
                className: "bg-(--module-mandats) hover:bg-(--module-mandats) hover:opacity-90",
              })}
            >
              Les compléter
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        ) : null}
        {aSurveiller.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun mandat à surveiller.</p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Mandats à surveiller">
            {aSurveiller.slice(0, 8).map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <Link href={`/mandats/${m.id}`} className="shrink-0 font-mono text-xs underline">
                    {m.numero}
                  </Link>
                  <span className="min-w-0 truncate font-medium" title={m.client.nom}>
                    {m.client.nom}
                  </span>
                  {m.membres[0] ? (
                    <span className="text-muted-foreground shrink-0 text-xs">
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
        {aSurveiller.length > 8 ? (
          <p className="text-muted-foreground text-sm">
            Et {aSurveiller.length - 8} autre{aSurveiller.length - 8 > 1 ? "s" : ""} :{" "}
            <Link href="/mandats" className="underline">
              voir le portefeuille
            </Link>
            .
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
