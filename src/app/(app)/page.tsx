import type { Metadata } from "next";
import Link from "next/link";
import {
  Briefcase,
  ChevronRight,
  KanbanSquare,
  ListTodo,
  Plus,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { BadgesEntites } from "@/components/clients/badges-entites";
import { MesRecommandations } from "@/components/opportunites/mes-recommandations";
import { ListeTaches } from "@/components/taches/liste-taches";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionRapide, PastilleModule } from "@/components/ui/module";
import { LIMITE_TACHES_ACCUEIL, phraseResume, resumerTaches } from "@/lib/accueil/regles";
import { chargerDerniersClients } from "@/lib/accueil/service";
import { requireUser } from "@/lib/auth/session";
import { initiales } from "@/lib/format";
import { dbPour } from "@/lib/db";
import { chargerMesRecommandations } from "@/lib/opportunites/service";
import { aujourdhuiUtc, trierTaches } from "@/lib/taches/regles";
import { chargerMesTaches } from "@/lib/taches/service";
import { CarteMaCapacite } from "@/components/cockpit/carte-ma-capacite";
import { CarteDemandesEnRetard } from "@/components/demandes/carte-demandes-retard";
import { CarteControlesAFaire } from "@/components/qualite/carte-controles";
import { chargerControlesAFaire } from "@/lib/qualite/service";
import { chargerMesDemandesEnRetard } from "@/lib/demandes/service";
import { CarteDepassements } from "@/components/finances/carte-depassements";
import { chargerMaCapacite } from "@/lib/capacite/service";
import { CarteMesMandats } from "@/components/mandats/carte-mes-mandats";
import { chargerMesDepassements, lire } from "@/lib/finances/service";
import { chargerMesMandats } from "@/lib/mandats/service";
import { changerStatutTacheAction } from "./taches/actions";

export const metadata: Metadata = { title: "Accueil" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** « mardi 15 décembre », à l'heure suisse. */
const FORMAT_JOUR = new Intl.DateTimeFormat("fr-CH", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Zurich",
});

/**
 * Accueil collaborateur (refonte UX, direction A) : recherche rapide, actions
 * rapides, « Mes tâches » (échues en premier), « Mes mandats », « Derniers
 * clients consultés » (journal de lecture), « Mes recommandations ».
 * Chaque bloc n'apparaît que si la permission correspondante est accordée ; les
 * pages cibles revérifient de leur côté.
 */
export default async function Accueil({ searchParams }: Props) {
  const utilisateur = await requireUser();
  const params = await searchParams;
  const message = typeof params["message"] === "string" ? params["message"].slice(0, 200) : null;
  const erreur = typeof params["erreur"] === "string" ? params["erreur"].slice(0, 200) : null;
  const db = dbPour(utilisateur.contexte);
  const peutLire = utilisateur.permissions.includes("client.lire");
  const peutCreer = utilisateur.permissions.includes("client.ecrire");
  const peutTaches = utilisateur.permissions.includes("tache.gerer");
  const peutOpportunites = utilisateur.permissions.includes("opportunite.gerer");
  const peutMandats = utilisateur.permissions.includes("mandat.consulter");
  // FMS lot 4, étape 4.0 : « Mon cockpit » pour qui saisit du temps.
  const peutTemps = utilisateur.permissions.includes("temps.saisir");

  const anneeEnCours = new Date().getUTCFullYear();
  // FMS lot 5, étape 5.2 : mes demandes en retard (RLS ; module fermé : aucune).
  const peutDemandes = utilisateur.permissions.includes("demande.saisir");
  const [
    derniers,
    taches,
    recommandations,
    mesMandats,
    depassements,
    maCapacite,
    demandesRetard,
    controles,
  ] = await Promise.all([
    peutLire ? chargerDerniersClients(db, utilisateur.id) : Promise.resolve([]),
    peutTaches ? chargerMesTaches(db, utilisateur.id).then((t) => t.miennes) : Promise.resolve([]),
    peutOpportunites ? chargerMesRecommandations(db, utilisateur.id) : Promise.resolve([]),
    peutMandats ? chargerMesMandats(db, utilisateur.id) : Promise.resolve([]),
    // FMS lot 3, étape 3.4 : la RLS d'alerte_budget borne (responsable, module ouvert).
    peutMandats
      ? lire(utilisateur, (tx) => chargerMesDepassements(tx, utilisateur.id, anneeEnCours))
      : Promise.resolve([]),
    // La fonction se tait si le module Cockpit est fermé : la carte aussi.
    peutTemps
      ? lire(utilisateur, (tx) => chargerMaCapacite(tx, utilisateur.id, aujourdhuiUtc()))
      : Promise.resolve(null),
    peutDemandes
      ? lire(utilisateur, (tx) => chargerMesDemandesEnRetard(tx, utilisateur.id, aujourdhuiUtc()))
      : Promise.resolve([]),
    // FMS lot 5, étape 5.5 : les contrôles que je peux faire (la base décide qui).
    peutTaches ? lire(utilisateur, (tx) => chargerControlesAFaire(tx)) : Promise.resolve([]),
  ]);
  const aujourdhui = aujourdhuiUtc();
  const resume = resumerTaches(taches, aujourdhui);
  const tachesAffichees = trierTaches(taches, aujourdhui).slice(0, LIMITE_TACHES_ACCUEIL);

  const jour = FORMAT_JOUR.format(new Date());
  return (
    <section aria-labelledby="titre" className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="titre" className="text-3xl">
            Bonjour {utilisateur.prenom}
          </h1>
          <p className="text-muted-foreground mt-1.5 text-base">
            <span className="inline-block first-letter:uppercase">{jour}</span>
            {" · "}
            {peutTaches ? phraseResume(resume) : "Bienvenue dans la web-app du groupe Z."}
          </p>
        </div>
        {peutLire ? (
          <form
            method="get"
            action="/clients"
            role="search"
            aria-label="Recherche rapide"
            className="flex w-full items-center gap-2 sm:w-auto"
          >
            <Label htmlFor="recherche-rapide" className="sr-only">
              Rechercher un client
            </Label>
            <div className="relative flex-1 sm:w-80">
              <Search
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
              />
              <Input
                id="recherche-rapide"
                name="q"
                type="search"
                placeholder="Nom, IDE, e-mail, n° groupe…"
                maxLength={120}
                autoComplete="off"
                className="h-11 rounded-xl bg-white pl-10"
              />
            </div>
            <Button type="submit" variant="outline" size="lg" className="bg-white">
              Rechercher
            </Button>
          </form>
        ) : null}
      </div>
      {message ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {message}
        </p>
      ) : null}
      {erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-xl border px-4 py-3 text-sm"
        >
          {erreur}
        </p>
      ) : null}

      {peutCreer || peutTaches || peutMandats || peutOpportunites ? (
        <nav aria-label="Actions rapides" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {peutCreer ? (
            <ActionRapide
              href="/clients/nouveau"
              module="clients"
              icone={<UserPlus />}
              titre="Ouvrir un client"
              precision="Créer une nouvelle fiche"
            />
          ) : null}
          {peutTaches ? (
            <ActionRapide
              href="/taches?nouvelle=1"
              module="taches"
              icone={<Plus />}
              titre="Créer une tâche"
              precision="Pour vous ou un collègue"
            />
          ) : null}
          {peutMandats ? (
            <ActionRapide
              href="/mandats"
              module="mandats"
              icone={<Briefcase />}
              titre="Mon portefeuille"
              precision="Les mandats que je suis"
            />
          ) : peutOpportunites ? (
            <ActionRapide
              href="/pipeline"
              module="pipeline"
              icone={<KanbanSquare />}
              titre="Mon pipeline"
              precision="Les opportunités en cours"
            />
          ) : null}
        </nav>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {peutTaches ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-3 text-lg">
                  <PastilleModule module="taches">
                    <ListTodo />
                  </PastilleModule>
                  Mes tâches
                </CardTitle>
                <CardDescription>
                  Les {LIMITE_TACHES_ACCUEIL} plus urgentes, échues en premier.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ListeTaches
                  taches={tachesAffichees}
                  libelle="Mes tâches"
                  retour="/"
                  action={changerStatutTacheAction}
                  peutGerer
                  vide="Aucune tâche ouverte. Bonne journée !"
                />
                <Link
                  href="/taches"
                  className="inline-block text-sm font-medium text-(--module-taches) hover:underline"
                >
                  Toutes mes tâches
                </Link>
              </CardContent>
            </Card>
          ) : null}
          {peutOpportunites ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-3 text-lg">
                  <PastilleModule module="pipeline">
                    <KanbanSquare />
                  </PastilleModule>
                  Mes recommandations
                </CardTitle>
                <CardDescription>
                  Les services que vous avez recommandés à d&apos;autres entités.{" "}
                  <Link href="/pipeline" className="underline">
                    Ouvrir le pipeline
                  </Link>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <MesRecommandations recommandations={recommandations} />
              </CardContent>
            </Card>
          ) : null}
        </div>
        <div className="space-y-6">
          <CarteControlesAFaire controles={controles} />
          <CarteDemandesEnRetard demandes={demandesRetard} />
          {maCapacite ? <CarteMaCapacite capacite={maCapacite} /> : null}
          <CarteDepassements depassements={depassements} annee={anneeEnCours} />
          {peutMandats ? <CarteMesMandats mandats={mesMandats} /> : null}
          {peutLire ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-3 text-lg">
                  <PastilleModule module="clients">
                    <Users />
                  </PastilleModule>
                  Derniers clients consultés
                </CardTitle>
              </CardHeader>
              <CardContent>
                {derniers.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Aucune fiche consultée pour l&apos;instant.{" "}
                    <Link href="/clients" className="underline">
                      Voir les clients
                    </Link>
                  </p>
                ) : (
                  <ul className="divide-border divide-y" aria-label="Derniers clients consultés">
                    {derniers.map((c) => (
                      <li key={c.id} className="relative flex items-center gap-3 py-3">
                        <span
                          aria-hidden="true"
                          className="grid size-9 shrink-0 place-items-center rounded-full bg-(--module-clients) text-xs font-semibold text-white"
                        >
                          {initiales(c.nom)}
                        </span>
                        <span className="min-w-0 flex-1 space-y-1">
                          <Link
                            href={`/clients/${c.id}`}
                            className="block truncate font-medium after:absolute after:inset-0 hover:underline"
                            title={c.nom}
                          >
                            {c.nom}
                          </Link>
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-muted-foreground text-xs">{c.numeroGroupe}</span>
                            <BadgesEntites
                              relations={c.entites.map((e) => ({
                                code: e.entite.code,
                                statut: e.statut,
                              }))}
                              libelle={`Entités de ${c.nom}`}
                            />
                          </span>
                        </span>
                        <ChevronRight aria-hidden="true" className="text-muted-foreground size-4" />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
      {!peutLire && !peutTaches ? (
        <p className="text-muted-foreground text-sm">
          Utilisez le menu pour accéder à l&apos;administration.
        </p>
      ) : null}
    </section>
  );
}
