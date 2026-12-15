import Link from "next/link";
import type { RoleAffectation } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import { LIBELLES_STATUT_MANDAT, nousNousOccuponsDe } from "@/lib/mandats/regles";
import type { chargerMandatsClient } from "@/lib/mandats/service";

type Mandats = Awaited<ReturnType<typeof chargerMandatsClient>>;

const LIBELLES_ROLE_AFFECTATION: Record<RoleAffectation, string> = {
  conseiller_principal: "conseiller principal",
  gestionnaire: "gestionnaire",
  conseiller: "conseiller",
};
const ORDRE_ROLE: Record<RoleAffectation, number> = {
  conseiller_principal: 0,
  gestionnaire: 1,
  conseiller: 2,
};

/**
 * Onglet Fiduciaire de la fiche client (FMS lot 1, étape 1.3, écran 4) :
 * résumé du mandat en cours et lien vers sa fiche ; mandats terminés en lien.
 */
export function ResumeMandat({
  clientId,
  mandats,
  peutCreer,
  affectations,
}: {
  clientId: string;
  mandats: Mandats;
  peutCreer: boolean;
  /** Affectations fiduciaires du client (lecture seule, dérivées du mandat en cours). */
  affectations: readonly {
    role: RoleAffectation;
    utilisateur: { prenom: string; nom: string };
  }[];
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
        {affectations.length > 0 ? (
          <p>
            <span className="text-muted-foreground">Affectations : </span>
            {[...affectations]
              .sort((a, b) => ORDRE_ROLE[a.role] - ORDRE_ROLE[b.role])
              .map(
                (a) => `${nomCollaborateur(a.utilisateur)} (${LIBELLES_ROLE_AFFECTATION[a.role]})`,
              )
              .join(", ")}
            {ouvert ? (
              <span className="text-muted-foreground block text-xs">
                Elles suivent l&apos;équipe du mandat : on les change dans son onglet Équipe.
              </span>
            ) : null}
          </p>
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
