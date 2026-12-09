import type { Metadata } from "next";
import { z } from "zod";
import { FormulaireOpportunite } from "@/components/opportunites/formulaire-opportunite";
import { MesRecommandations } from "@/components/opportunites/mes-recommandations";
import { TableauPipeline } from "@/components/opportunites/tableau-pipeline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { formaterMontant } from "@/lib/format";
import {
  LIBELLES_ORIGINE,
  LIBELLES_STATUT_OPPORTUNITE,
  optionsServices,
  schemaFiltres,
} from "@/lib/opportunites/regles";
import { chargerMesRecommandations, chargerPipeline } from "@/lib/opportunites/service";
import { chargerCollaborateurs } from "@/lib/taches/service";
import { changerStatutOpportuniteAction, creerOpportuniteAction } from "./actions";

export const metadata: Metadata = { title: "Pipeline" };

const schemaRecherche = schemaFiltres.extend({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Pipeline des opportunités de mes entités : colonnes par statut, filtres
 * (entité, responsable, service, origine), création et recommandation interne,
 * liste repliée des opportunités perdues, « Mes recommandations ».
 */
export default async function PagePipeline({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("opportunite.gerer", "/pipeline");
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const filtres = {
    entite: recherche.entite,
    responsable: recherche.responsable,
    service: recherche.service,
    origine: recherche.origine,
  };
  const [pipeline, recommandations, collaborateurs] = await Promise.all([
    chargerPipeline(db, utilisateur, filtres),
    chargerMesRecommandations(db, utilisateur.id),
    chargerCollaborateurs(db),
  ]);
  const requete = new URLSearchParams(
    Object.entries(filtres).filter((e): e is [string, string] => typeof e[1] === "string"),
  ).toString();
  const retour = requete ? `/pipeline?${requete}` : "/pipeline";
  const services = optionsServices().filter(
    (o) =>
      utilisateur.entites.includes(o.entite) && (!filtres.entite || o.entite === filtres.entite),
  );

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Pipeline
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Les opportunités de vos entités, détectées par les règles, saisies à la main ou
          recommandées par un collègue. Déplacez une carte à la souris ou avec « Déplacer vers ».
        </p>
      </div>
      {recherche.message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {recherche.message}
        </p>
      ) : null}
      {recherche.erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {recherche.erreur}
        </p>
      ) : null}

      <form
        method="get"
        action="/pipeline"
        aria-label="Filtres du pipeline"
        className="flex flex-wrap items-end gap-2"
      >
        <div className="space-y-1">
          <Label htmlFor="filtre-entite">Entité</Label>
          <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
            <NativeSelectOption value="">Toutes mes entités</NativeSelectOption>
            {utilisateur.entites.map((e) => (
              <NativeSelectOption key={e} value={e}>
                {ENTITES_UI[e].libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filtre-responsable">Responsable</Label>
          <NativeSelect
            id="filtre-responsable"
            name="responsable"
            defaultValue={filtres.responsable ?? ""}
          >
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {collaborateurs.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.prenom} {c.nom}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filtre-service">Service</Label>
          <NativeSelect id="filtre-service" name="service" defaultValue={filtres.service ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {services.map((s) => (
              <NativeSelectOption key={s.valeur} value={s.valeur.split(":")[1]}>
                {s.libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filtre-origine">Origine</Label>
          <NativeSelect id="filtre-origine" name="origine" defaultValue={filtres.origine ?? ""}>
            <NativeSelectOption value="">Toutes</NativeSelectOption>
            {(["regle", "manuelle", "recommandation"] as const).map((o) => (
              <NativeSelectOption key={o} value={o}>
                {LIBELLES_ORIGINE[o]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Filtrer
        </Button>
      </form>

      <TableauPipeline
        pipeline={pipeline}
        retour={retour}
        action={changerStatutOpportuniteAction}
      />

      <details className="rounded-lg border">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
          {LIBELLES_STATUT_OPPORTUNITE.perdue}s ({pipeline.perdues.length})
        </summary>
        {pipeline.perdues.length === 0 ? (
          <p className="text-muted-foreground px-3 pb-3 text-sm">Aucune opportunité perdue.</p>
        ) : (
          <ul className="divide-border divide-y px-3 pb-2" aria-label="Opportunités perdues">
            {pipeline.perdues.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{c.client.nom}</span> · {c.titre} ·{" "}
                  {c.serviceLibelle}
                  {c.montantEstime !== null
                    ? ` · ${formaterMontant(c.montantEstime, { devise: true })}`
                    : ""}
                  {c.motifPerte ? (
                    <span className="text-muted-foreground"> — motif : {c.motifPerte}</span>
                  ) : null}
                </span>
                <form action={changerStatutOpportuniteAction}>
                  <input type="hidden" name="retour" value={retour} />
                  <input type="hidden" name="opportuniteId" value={c.id} />
                  <input type="hidden" name="statut" value="detectee" />
                  <Button type="submit" size="sm" variant="outline">
                    Rouvrir
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </details>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Nouvelle opportunité ou recommandation</CardTitle>
            <CardDescription>
              Un service d&apos;une de vos entités crée une opportunité dans votre pipeline ; un
              service d&apos;une autre entité lui est recommandé.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FormulaireOpportunite
              action={creerOpportuniteAction}
              retour={retour}
              entites={utilisateur.entites}
              collaborateurs={collaborateurs}
              responsableParDefaut={utilisateur.id}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mes recommandations</CardTitle>
            <CardDescription>
              Ce que vous avez recommandé à d&apos;autres entités : vous n&apos;en voyez que le
              statut.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MesRecommandations recommandations={recommandations} />
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
