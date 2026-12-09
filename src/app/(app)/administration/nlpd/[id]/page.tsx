import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PlanEffacement, RapportEffacementVue } from "@/components/nlpd/plan-effacement";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { journaliserLecture } from "@/lib/audit";
import { exiger } from "@/lib/authz";
import { LIBELLES_STATUT_CLIENT } from "@/lib/clients/referentiels";
import { formaterDateHeure, nomCollaborateur } from "@/lib/format";
import { LIBELLES_TABLE } from "@/lib/nlpd/regles";
import {
  apercuEffacement,
  chargerDossierClient,
  comptagesDossier,
  type RapportEffacement,
} from "@/lib/nlpd/service";
import { effacerClientAction } from "../actions";

export const metadata: Metadata = { title: "Dossier nLPD" };

const schemaParams = z.object({ id: z.uuid() });
const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

/**
 * Dossier nLPD d'un client : résumé, export ZIP (motif obligatoire), aperçu
 * puis exécution de l'effacement (`nlpd.effacer`), rapports des effacements.
 */
export default async function PageDossierNlpd({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db, contexte, utilisateur } = await exiger(
    "nlpd.exporter",
    `/administration/nlpd/${lu.data.id}`,
  );
  const dossier = await chargerDossierClient(db, lu.data.id);
  if (!dossier) {
    notFound();
  }
  await journaliserLecture(contexte, {
    ressource: "client",
    ressourceId: dossier.id,
    clientId: dossier.id,
    details: { ecran: "nlpd" },
  });
  const recherche = schemaRecherche.safeParse(await searchParams);
  const message = recherche.success ? recherche.data.message : undefined;
  const erreur = recherche.success ? recherche.data.erreur : undefined;
  const peutEffacer = utilisateur.permissions.includes("nlpd.effacer");
  const effacable = peutEffacer && dossier.statut !== "efface";
  const plan = effacable ? await apercuEffacement(db, dossier) : [];
  const comptages = comptagesDossier(dossier);

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/administration" className="hover:underline">
          Administration
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href="/administration/nlpd" className="hover:underline">
          nLPD
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{dossier.numeroGroupe}</span>
      </nav>
      <div>
        <h1 id="titre" className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
          {dossier.nom}
          <Badge variant={dossier.statut === "efface" ? "destructive" : "secondary"}>
            {LIBELLES_STATUT_CLIENT[dossier.statut]}
          </Badge>
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {dossier.numeroGroupe} · {dossier.type === "societe" ? "société" : "personne"} · fiche
          créée le {formaterDateHeure(dossier.createdAt)} · entités :{" "}
          {dossier.entites.map((e) => e.entite.nom).join(", ") || "aucune"}
        </p>
      </div>
      {message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {message}
        </p>
      ) : null}
      {erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {erreur}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Contenu du dossier</CardTitle>
          <CardDescription>
            Toutes entités et sensibilités comprises (lecture nLPD).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl
            className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]"
            aria-label="Contenu du dossier"
          >
            {Object.entries(LIBELLES_TABLE).map(([table, libelle]) => (
              <div key={table} className="contents">
                <dt className="font-medium">{libelle}</dt>
                <dd>{comptages[table as keyof typeof LIBELLES_TABLE]}</dd>
              </div>
            ))}
            <dt className="font-medium">Documents</dt>
            <dd>
              {dossier.documents.filter((d) => !d.supprimeLe).length} (
              {dossier.documents.filter((d) => d.supprimeLe).length} supprimé(s) logiquement)
            </dd>
            <dt className="font-medium">Entrées du journal d&apos;audit</dt>
            <dd>{comptages.journal}</dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Exporter les données (droit d&apos;accès)</CardTitle>
          <CardDescription>
            Archive ZIP : <code>client.json</code> (toutes les tables, journal compris),{" "}
            <code>client.pdf</code> (lecture humaine) et les fichiers des documents. L&apos;export
            est journalisé avec le motif.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            method="get"
            action={`/api/nlpd/${dossier.id}/export`}
            className="space-y-3"
            aria-label="Export nLPD"
          >
            <div className="space-y-1.5">
              <Label htmlFor="motif-export">Motif de l&apos;export</Label>
              <Input
                id="motif-export"
                name="motif"
                required
                minLength={10}
                maxLength={1000}
                placeholder="Demande d'accès du client reçue le JJ.MM.AAAA"
              />
            </div>
            <Button type="submit" variant="outline">
              Exporter (ZIP)
            </Button>
          </form>
        </CardContent>
      </Card>

      {effacable ? (
        <Card>
          <CardHeader>
            <CardTitle>Effacer le client (droit à l&apos;effacement)</CardTitle>
            <CardDescription>
              Aperçu de ce qui sera effacé, conservé pour obligation légale (détaché de
              l&apos;identité) ou pseudonymisé. L&apos;exécution est immédiate et irréversible ;
              exportez d&apos;abord si nécessaire.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <PlanEffacement plan={plan} />
            <form action={effacerClientAction} className="space-y-3" aria-label="Effacement nLPD">
              <input type="hidden" name="clientId" value={dossier.id} />
              <div className="space-y-1.5">
                <Label htmlFor="motif-effacement">Motif de l&apos;effacement</Label>
                <Textarea
                  id="motif-effacement"
                  name="motif"
                  required
                  minLength={10}
                  maxLength={1000}
                  rows={2}
                  placeholder="Demande écrite du client reçue le JJ.MM.AAAA"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="confirmation"
                  name="confirmation"
                  type="checkbox"
                  required
                  className="border-input size-4 rounded"
                />
                <Label htmlFor="confirmation">
                  Je confirme l&apos;effacement définitif de {dossier.numeroGroupe}
                </Label>
              </div>
              <Button type="submit" variant="destructive">
                Effacer définitivement
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {dossier.effacements.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Rapports d&apos;effacement</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y" aria-label="Rapports d'effacement">
              {dossier.effacements.map((e) => (
                <li key={e.id} className="space-y-2 py-3">
                  <p className="text-sm">
                    Demandé le {formaterDateHeure(e.demandeLe)}
                    {e.executeLe ? `, exécuté le ${formaterDateHeure(e.executeLe)}` : ""} · motif :{" "}
                    {e.motif}
                  </p>
                  {e.rapport ? (
                    <RapportEffacementVue rapport={e.rapport as unknown as RapportEffacement} />
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <p className="text-muted-foreground text-xs">
        Dossier ouvert par {nomCollaborateur(utilisateur)} ; cette consultation est journalisée.
      </p>
    </section>
  );
}
