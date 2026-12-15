import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import { LIBELLES_STATUT_MANDAT, nousNousOccuponsDe } from "@/lib/mandats/regles";
import type { chargerMandatsClient } from "@/lib/mandats/service";

type Mandats = Awaited<ReturnType<typeof chargerMandatsClient>>;

/**
 * Onglet Fiduciaire de la fiche client (FMS lot 1, étape 1.3, écran 4) :
 * résumé du mandat en cours et lien vers sa fiche ; mandats terminés en lien.
 */
export function ResumeMandat({
  clientId,
  mandats,
  peutCreer,
}: {
  clientId: string;
  mandats: Mandats;
  peutCreer: boolean;
}) {
  const { ouvert, termines } = mandats;
  const responsable = ouvert?.membres[0];
  const nous = ouvert
    ? nousNousOccuponsDe(
        ouvert.prestations.map((p) => ({
          realisePar: p.realisePar,
          libelle: p.prestation.libelle,
        })),
      )
    : [];
  return (
    <Card aria-labelledby="titre-mandat">
      <CardHeader>
        <CardTitle id="titre-mandat">
          {ouvert ? (
            <>
              <Link href={`/mandats/${ouvert.id}`} className="hover:underline">
                Mandat {ouvert.numero}
              </Link>
              <Badge variant="outline" className="ml-3 align-middle">
                {LIBELLES_STATUT_MANDAT[ouvert.statut]}
              </Badge>
            </>
          ) : (
            "Mandat fiduciaire"
          )}
        </CardTitle>
        <CardDescription>
          {ouvert
            ? [
                responsable
                  ? `Responsable : ${nomCollaborateur(responsable.utilisateur)}`
                  : "Sans responsable",
                ouvert.debut ? `depuis le ${formaterDate(ouvert.debut)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Aucun mandat en cours."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {ouvert ? (
          <p>
            <span className="text-muted-foreground">Nous nous occupons de : </span>
            {nous.length > 0 ? nous.join(", ") : "aucune prestation renseignée."}
          </p>
        ) : peutCreer ? (
          <Button asChild>
            <Link href={`/mandats/nouveau?client=${clientId}`}>Créer un mandat</Link>
          </Button>
        ) : null}
        {termines.length > 0 ? (
          <p className="text-muted-foreground">
            Mandats terminés :{" "}
            {termines.map((m, i) => (
              <span key={m.id}>
                {i > 0 ? ", " : null}
                <Link href={`/mandats/${m.id}`} className="hover:underline">
                  {m.numero}
                </Link>
                {m.fin ? ` (fin le ${formaterDate(m.fin)})` : null}
              </span>
            ))}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
