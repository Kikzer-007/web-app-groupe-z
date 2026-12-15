import type { Metadata } from "next";
import Link from "next/link";
import { Search, UserPlus } from "lucide-react";
import { BadgesEntites } from "@/components/clients/badges-entites";
import { MesRecommandations } from "@/components/opportunites/mes-recommandations";
import { ListeTaches } from "@/components/taches/liste-taches";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LIMITE_TACHES_ACCUEIL, phraseResume, resumerTaches } from "@/lib/accueil/regles";
import { chargerDerniersClients } from "@/lib/accueil/service";
import { requireUser } from "@/lib/auth/session";
import { dbPour } from "@/lib/db";
import { chargerMesRecommandations } from "@/lib/opportunites/service";
import { aujourdhuiUtc, trierTaches } from "@/lib/taches/regles";
import { chargerMesTaches } from "@/lib/taches/service";
import { CarteMesMandats } from "@/components/mandats/carte-mes-mandats";
import { chargerMesMandats } from "@/lib/mandats/service";
import { changerStatutTacheAction } from "./taches/actions";

export const metadata: Metadata = { title: "Accueil" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Accueil collaborateur : recherche rapide, « Mes tâches » (échues en premier),
 * « Derniers clients consultés » (journal de lecture), bouton « Ouvrir un client ».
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

  const [derniers, taches, recommandations, mesMandats] = await Promise.all([
    peutLire ? chargerDerniersClients(db, utilisateur.id) : Promise.resolve([]),
    peutTaches ? chargerMesTaches(db, utilisateur.id).then((t) => t.miennes) : Promise.resolve([]),
    peutOpportunites ? chargerMesRecommandations(db, utilisateur.id) : Promise.resolve([]),
    peutMandats ? chargerMesMandats(db, utilisateur.id) : Promise.resolve([]),
  ]);
  const aujourdhui = aujourdhuiUtc();
  const resume = resumerTaches(taches, aujourdhui);
  const tachesAffichees = trierTaches(taches, aujourdhui).slice(0, LIMITE_TACHES_ACCUEIL);

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="titre" className="text-2xl font-semibold">
            Bonjour {utilisateur.prenom}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {peutTaches ? phraseResume(resume) : "Bienvenue dans la web-app du groupe Z."}
          </p>
        </div>
        {peutCreer ? (
          <Link href="/clients/nouveau" className={buttonVariants()}>
            <UserPlus aria-hidden="true" />
            Ouvrir un client
          </Link>
        ) : null}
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

      {peutLire ? (
        <form
          method="get"
          action="/clients"
          role="search"
          aria-label="Recherche rapide"
          className="flex flex-wrap items-end gap-2"
        >
          <div className="min-w-64 flex-1 space-y-1">
            <Label htmlFor="recherche-rapide">Rechercher un client</Label>
            <Input
              id="recherche-rapide"
              name="q"
              type="search"
              placeholder="Nom, raison sociale, IDE, e-mail, n° groupe"
              autoComplete="off"
            />
          </div>
          <Button type="submit" variant="outline">
            <Search aria-hidden="true" />
            Rechercher
          </Button>
        </form>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {peutTaches ? (
          <Card>
            <CardHeader>
              <CardTitle>Mes tâches</CardTitle>
              <CardDescription>
                Les {LIMITE_TACHES_ACCUEIL} plus urgentes, échues en premier.{" "}
                <Link href="/taches" className="underline">
                  Toutes mes tâches
                </Link>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ListeTaches
                taches={tachesAffichees}
                libelle="Mes tâches"
                retour="/"
                action={changerStatutTacheAction}
                peutGerer
                vide="Aucune tâche ouverte. Bonne journée !"
              />
            </CardContent>
          </Card>
        ) : null}
        {peutMandats ? <CarteMesMandats mandats={mesMandats} /> : null}
        {peutLire ? (
          <Card>
            <CardHeader>
              <CardTitle>Derniers clients consultés</CardTitle>
              <CardDescription>Les fiches que vous avez ouvertes récemment.</CardDescription>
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
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="flex items-center gap-3">
                        <span className="text-muted-foreground font-mono text-xs">
                          {c.numeroGroupe}
                        </span>
                        <Link href={`/clients/${c.id}`} className="font-medium underline">
                          {c.nom}
                        </Link>
                      </span>
                      <BadgesEntites
                        relations={c.entites.map((e) => ({
                          code: e.entite.code,
                          statut: e.statut,
                        }))}
                        libelle={`Entités de ${c.nom}`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
        {peutOpportunites ? (
          <Card>
            <CardHeader>
              <CardTitle>Mes recommandations</CardTitle>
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
      {!peutLire && !peutTaches ? (
        <p className="text-muted-foreground text-sm">
          Utilisez le menu pour accéder à l&apos;administration.
        </p>
      ) : null}
    </section>
  );
}
