import type { Metadata } from "next";
import { z } from "zod";
import { FormulaireTache } from "@/components/taches/formulaire-tache";
import { ListeTaches } from "@/components/taches/liste-taches";
import { ListChecks, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChiffreCle, EnTeteModule, couleursModule } from "@/components/ui/module";
import { aujourdhuiUtc, estEchue } from "@/lib/taches/regles";
import { Exporter } from "@/components/ui/exporter";
import { exiger } from "@/lib/authz";
import { chargerCollaborateurs, chargerMesTaches } from "@/lib/taches/service";
import { changerStatutTacheAction, creerTacheAction } from "./actions";

export const metadata: Metadata = { title: "Mes tâches" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * « Mes tâches » : mes tâches ouvertes (échues en premier), celles que j'ai
 * confiées à d'autres, les closes récentes, et la création rapide.
 * RLS : une tâche sans client n'est visible que par son responsable et son auteur.
 */
export default async function PageTaches({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("tache.gerer", "/taches");
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const [{ miennes, bloquees, confiees, closes }, collaborateurs] = await Promise.all([
    chargerMesTaches(db, utilisateur.id),
    chargerCollaborateurs(db),
  ]);

  const aujourdhui = aujourdhuiUtc();
  const enRetard = miennes.filter((t) => estEchue(t, aujourdhui)).length;
  const duJour = miennes.filter(
    (t) =>
      (t.statut === "a_faire" || t.statut === "en_cours") &&
      t.echeance?.getTime() === aujourdhui.getTime(),
  ).length;
  const chezLeClient = miennes.filter((t) => t.statut === "attente_client").length;

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-6xl space-y-6"
      style={couleursModule("taches")}
    >
      <EnTeteModule
        module="taches"
        icone={<ListChecks />}
        titre="Mes tâches"
        description="Les tâches en retard apparaissent en premier. Cliquez sur une tâche pour la commenter, la réassigner ou la lier à d'autres."
        actions={
          <>
            {utilisateur.permissions.includes("tache.exporter") ? (
              <Exporter
                route="/api/taches/export"
                description="Vos tâches ouvertes et celles que vous avez confiées. L'export est journalisé."
              />
            ) : null}
            <a href="#nouvelle-tache" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Nouvelle tâche
            </a>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ChiffreCle valeur={miennes.length} libelle="à faire" ton="module" />
        <ChiffreCle valeur={enRetard} libelle="en retard" ton="alerte" />
        <ChiffreCle valeur={duJour} libelle="pour aujourd'hui" ton="attention" />
        <ChiffreCle valeur={chezLeClient} libelle="chez le client" />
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

      <Card>
        <CardHeader>
          <CardTitle>À faire</CardTitle>
          <CardDescription>Vos tâches ouvertes, les plus urgentes en haut.</CardDescription>
        </CardHeader>
        <CardContent>
          <ListeTaches
            taches={miennes}
            libelle="Mes tâches à faire"
            retour="/taches"
            action={changerStatutTacheAction}
            peutGerer
            vide="Aucune tâche ouverte : tout est à jour."
          />
        </CardContent>
      </Card>

      {bloquees.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>En attente d&apos;autres tâches</CardTitle>
            <CardDescription>
              Elles reviendront dans « À faire » dès que les tâches qui les bloquent seront
              terminées.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ListeTaches
              taches={bloquees}
              libelle="Mes tâches en attente d'autres tâches"
              retour="/taches"
              action={changerStatutTacheAction}
              peutGerer
            />
          </CardContent>
        </Card>
      ) : null}

      <Card id="nouvelle-tache" className="scroll-mt-24">
        <CardHeader>
          <CardTitle>Nouvelle tâche</CardTitle>
          <CardDescription>
            Pour vous ou pour un collaborateur de vos entités ; rattachée à un client par son numéro
            groupe si besoin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormulaireTache
            action={creerTacheAction}
            retour="/taches"
            entites={utilisateur.entites}
            collaborateurs={collaborateurs}
            responsableParDefaut={utilisateur.id}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Confiées à d&apos;autres ({confiees.length})</CardTitle>
          <CardDescription>
            Tâches que vous avez créées pour un autre collaborateur.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ListeTaches
            taches={confiees}
            libelle="Tâches confiées à d'autres"
            retour="/taches"
            action={changerStatutTacheAction}
            peutGerer
            vide="Aucune tâche confiée."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Terminées ou annulées</CardTitle>
          <CardDescription>Les vingt dernières. « Réouvrir » les remet à faire.</CardDescription>
        </CardHeader>
        <CardContent>
          <ListeTaches
            taches={closes}
            libelle="Tâches terminées ou annulées"
            retour="/taches"
            action={changerStatutTacheAction}
            peutGerer
            vide="Aucune tâche close."
          />
        </CardContent>
      </Card>
    </section>
  );
}
