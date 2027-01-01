import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  List,
  ListChecks,
  Plus,
  Users,
} from "lucide-react";
import { CalendrierTaches } from "@/components/taches/calendrier-taches";
import { ChargeEquipe } from "@/components/taches/charge-equipe";
import { FormulaireTache } from "@/components/taches/formulaire-tache";
import { ListeTaches } from "@/components/taches/liste-taches";
import { TableauTaches, type ColonneTaches } from "@/components/taches/tableau-taches";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChiffreCle, EnTeteModule, couleursModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Exporter } from "@/components/ui/exporter";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { bornesMois, cleMois, libelleMois, lireMois, moisVoisin } from "@/lib/echeances/regles";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  aujourdhuiUtc,
  estEchue,
  LIBELLES_STATUT_TACHE,
  STATUTS_TACHE,
  trierTaches,
} from "@/lib/taches/regles";
import { chargerDerniersClients } from "@/lib/accueil/service";
import {
  chargerCollaborateurs,
  chargerMesClients,
  chargerMesTaches,
  chargerTachesVue,
  type TacheChargee,
} from "@/lib/taches/service";
import {
  chargeParPersonne,
  COLONNES_TABLEAU,
  COOKIE_VUE_TACHES,
  filtresActifs,
  LIBELLES_PORTEE,
  LIBELLES_VUE,
  lireFiltresTaches,
  parametresFiltres,
  PORTEES,
  porteeEffective,
  semainesAffichees,
  urlTaches,
  VUES_TACHES,
  type VueTaches,
} from "@/lib/taches/vues";
import { changerStatutTacheAction, creerTacheAction } from "./actions";

export const metadata: Metadata = { title: "Mes tâches" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
  /** `?nouvelle=1` (accueil, « Créer une tâche ») : ouvre la fenêtre de création. */
  nouvelle: z.string().max(5).optional(),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * « Mes tâches » : mes tâches ouvertes (échues en premier), celles que j'ai
 * confiées à d'autres, les closes récentes, et la création rapide.
 * RLS : une tâche sans client n'est visible que par son responsable et son auteur.
 */
export default async function PageTaches({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("tache.gerer", "/taches");
  const parametres = await searchParams;
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(parametres).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const filtres = lireFiltresTaches(parametres);
  const memorisee = (await cookies()).get(COOKIE_VUE_TACHES)?.value;
  const vue: VueTaches = filtres.vue ?? VUES_TACHES.find((v) => v === memorisee) ?? "liste";
  const aujourdhui = aujourdhuiUtc();
  const mois = filtres.mois ?? cleMois(aujourdhui);
  const parDefaut = vue === "liste" && !filtresActifs(filtres);
  const retour = urlTaches(vue, filtres);

  const [
    { miennes, bloquees, confiees, closes },
    collaborateurs,
    selection,
    mesClients,
    derniersClients,
  ] = await Promise.all([
    chargerMesTaches(db, utilisateur.id),
    chargerCollaborateurs(db),
    parDefaut
      ? Promise.resolve([] as TacheChargee[])
      : chargerTachesVue(db, utilisateur.id, filtres, {
          vue,
          aujourdhui,
          bornes: vue === "calendrier" ? bornesMois(mois) : undefined,
        }),
    chargerMesClients(db, utilisateur.id),
    chargerDerniersClients(db, utilisateur.id),
  ]);
  // Clients proposés à la création : les derniers consultés d'abord, puis les miens.
  const clientsProposes = [
    ...new Map(
      [...derniersClients, ...mesClients]
        .filter((c) => !("statut" in c) || c.statut !== "efface")
        .map((c) => [c.numeroGroupe, { numeroGroupe: c.numeroGroupe, nom: c.nom }]),
    ).values(),
  ];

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
                parametres={{ vue, ...parametresFiltres(filtres) }}
                description="Les tâches de la vue affichée, avec ses filtres. L'export est journalisé."
              />
            ) : null}
            <FormulaireTache
              action={creerTacheAction}
              retour={retour}
              entites={utilisateur.entites}
              collaborateurs={collaborateurs}
              responsableParDefaut={utilisateur.id}
              clients={clientsProposes}
              declencheur={{
                libelle: "Nouvelle tâche",
                icone: <Plus aria-hidden="true" />,
                variante: "default",
              }}
              ouvrirAuChargement={recherche.nouvelle === "1"}
            />
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/taches?vue=liste"
          className={LIEN_CHIFFRE}
          aria-label={`${miennes.length} à faire : voir mes tâches`}
        >
          <ChiffreCle valeur={miennes.length} libelle="à faire" ton="module" />
        </Link>
        <Link
          href={urlTaches("liste", { retard: "1" })}
          className={LIEN_CHIFFRE}
          aria-label={`${enRetard} en retard : voir les tâches en retard`}
        >
          <ChiffreCle valeur={enRetard} libelle="en retard" ton="alerte" />
        </Link>
        <ChiffreCle valeur={duJour} libelle="pour aujourd'hui" ton="attention" />
        <Link
          href={urlTaches("liste", { statut: "attente_client" })}
          className={LIEN_CHIFFRE}
          aria-label={`${chezLeClient} chez le client : voir les tâches chez le client`}
        >
          <ChiffreCle valeur={chezLeClient} libelle="chez le client" />
        </Link>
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

      <SelecteurVue vue={vue} filtres={filtres} />
      <BarreFiltres
        vue={vue}
        filtres={filtres}
        mois={mois}
        entites={utilisateur.entites}
        collaborateurs={collaborateurs}
      />

      {parDefaut ? (
        <>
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
              <CardDescription>
                Les vingt dernières. « Réouvrir » les remet à faire.
              </CardDescription>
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
        </>
      ) : vue === "liste" ? (
        <Card>
          <CardHeader>
            <CardTitle>Tâches sélectionnées ({selection.length})</CardTitle>
            <CardDescription>
              {LIBELLES_PORTEE[porteeEffective(filtres, vue)]}, selon les filtres choisis.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ListeTaches
              taches={selection}
              libelle="Tâches sélectionnées"
              retour={retour}
              action={changerStatutTacheAction}
              peutGerer
              vide="Aucune tâche ne correspond à ces filtres. Élargissez-les ou réinitialisez-les."
            />
            {selection.length === 0 ? <LienReinitialiser vue={vue} /> : null}
          </CardContent>
        </Card>
      ) : vue === "tableau" ? (
        <>
          {selection.length === 0 ? (
            <AucuneTache vue={vue} filtree={filtresActifs(filtres)} />
          ) : null}
          <TableauTaches
            colonnes={colonnesTableau(selection, aujourdhui)}
            retour={retour}
            action={changerStatutTacheAction}
          />
        </>
      ) : vue === "personne" ? (
        <Card>
          <CardHeader>
            <CardTitle>Charge par personne</CardTitle>
            <CardDescription>
              Tâches non closes et temps prévu par semaine d&apos;échéance (
              {LIBELLES_PORTEE[porteeEffective(filtres, vue)].toLowerCase()}). Les tâches
              personnelles d&apos;un collègue sans client ne sont visibles que de lui.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChargeEquipe
              lignes={chargeParPersonne(selection, aujourdhui)}
              semaines={semainesAffichees(aujourdhui)}
              lienPersonne={(id) =>
                urlTaches("liste", { ...filtres, portee: "toutes", responsable: id })
              }
            />
            {selection.length === 0 && filtresActifs(filtres) ? (
              <LienReinitialiser vue={vue} />
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl capitalize">
              {libelleMois(lireMois(mois).annee, lireMois(mois).mois)}
            </h2>
            <nav aria-label="Changer de mois" className="flex gap-2">
              <Link
                href={urlTaches("calendrier", { ...filtres, mois: moisVoisin(mois, -1) })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <ChevronLeft aria-hidden="true" />
                Mois précédent
              </Link>
              <Link
                href={urlTaches("calendrier", { ...filtres, mois: undefined })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Ce mois
              </Link>
              <Link
                href={urlTaches("calendrier", { ...filtres, mois: moisVoisin(mois, 1) })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Mois suivant
                <ChevronRight aria-hidden="true" />
              </Link>
            </nav>
          </div>
          {selection.every((t) => !t.echeance) ? (
            <AucuneTache vue={vue} filtree={filtresActifs(filtres)} mois />
          ) : null}
          <CalendrierTaches mois={mois} taches={selection} aujourdhui={aujourdhui} />
          <p className="text-muted-foreground text-sm">
            Seules les tâches avec une échéance figurent au calendrier.
          </p>
        </div>
      )}
    </section>
  );
}

/** Cartes du tableau, échues et urgentes en haut de chaque colonne. */
function colonnesTableau(taches: readonly TacheChargee[], aujourdhui: Date): ColonneTaches[] {
  const triees = trierTaches(taches, aujourdhui);
  return COLONNES_TABLEAU.map((statut) => ({
    statut,
    cartes: triees
      .filter((t) => t.statut === statut)
      .map((t) => ({
        id: t.id,
        titre: t.titre,
        statut: t.statut,
        priorite: t.priorite,
        echeance: t.echeance ? formaterDate(t.echeance) : null,
        echue: estEchue(t, aujourdhui),
        client: t.client ? `${t.client.nom} (${t.client.numeroGroupe})` : null,
        responsable: nomCollaborateur(t.responsable),
        dureePrevueMinutes: t.dureePrevueMinutes,
      })),
  }));
}

/** Lien « Réinitialiser les filtres » d'un état vide (même cible que la barre de filtres). */
function LienReinitialiser({ vue }: { vue: VueTaches }) {
  return (
    <Link
      href={`/taches?vue=${vue}`}
      className={buttonVariants({ variant: "outline", size: "sm", className: "mt-3" })}
    >
      Réinitialiser les filtres
    </Link>
  );
}

/** État vide des vues tableau et calendrier : rien ne correspond à la sélection. */
function AucuneTache({
  vue,
  filtree,
  mois = false,
}: {
  vue: VueTaches;
  filtree: boolean;
  mois?: boolean;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-black/5"
    >
      <p className="text-muted-foreground">
        {mois ? "Aucune tâche avec une échéance ce mois-ci" : "Aucune tâche dans cette vue"}
        {filtree ? " pour ces filtres." : "."}
      </p>
      {filtree ? (
        <Link
          href={`/taches?vue=${vue}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Réinitialiser les filtres
        </Link>
      ) : null}
    </div>
  );
}

/** Chiffre clé cliquable : mène au filtre correspondant. */
const LIEN_CHIFFRE =
  "block rounded-2xl transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-(--module-taches)/50 focus-visible:outline-none";

const ICONES_VUE = { liste: List, tableau: Columns3, personne: Users, calendrier: CalendarDays };

/** Choix de la vue : un lien par vue, mémorisée par /api/taches/vue. */
function SelecteurVue({
  vue,
  filtres,
}: {
  vue: VueTaches;
  filtres: ReturnType<typeof lireFiltresTaches>;
}) {
  return (
    <nav aria-label="Vues des tâches">
      <ul className="flex flex-wrap gap-2">
        {VUES_TACHES.map((v) => {
          const Icone = ICONES_VUE[v];
          const q = new URLSearchParams({ vue: v, ...parametresFiltres(filtres) });
          return (
            <li key={v}>
              <Link
                href={`/api/taches/vue?${q.toString()}`}
                aria-current={v === vue ? "page" : undefined}
                prefetch={false}
                className={[
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1",
                  v === vue
                    ? "bg-(--module-taches) text-white ring-(--module-taches)"
                    : "bg-white ring-black/10 hover:bg-(--module-taches-teinte)",
                ].join(" ")}
              >
                <Icone aria-hidden="true" className="size-4" />
                {LIBELLES_VUE[v]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Filtres communs aux quatre vues (formulaire GET, sans JavaScript). */
function BarreFiltres({
  vue,
  filtres,
  mois,
  entites,
  collaborateurs,
}: {
  vue: VueTaches;
  filtres: ReturnType<typeof lireFiltresTaches>;
  mois: string;
  entites: readonly (keyof typeof ENTITES_UI)[];
  collaborateurs: readonly { id: string; prenom: string; nom: string }[];
}) {
  return (
    <form
      method="get"
      action="/taches"
      aria-label="Filtres des tâches"
      className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5"
    >
      <input type="hidden" name="vue" value={vue} />
      {vue === "calendrier" && filtres.mois ? (
        <input type="hidden" name="mois" value={mois} />
      ) : null}
      <div className="space-y-1">
        <Label htmlFor="filtre-portee">Tâches</Label>
        <NativeSelect id="filtre-portee" name="portee" defaultValue={porteeEffective(filtres, vue)}>
          {PORTEES.map((p) => (
            <NativeSelectOption key={p} value={p}>
              {LIBELLES_PORTEE[p]}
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
          <NativeSelectOption value="">Selon le choix « Tâches »</NativeSelectOption>
          {collaborateurs.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.prenom} {c.nom}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="filtre-statut">Statut</Label>
        <NativeSelect id="filtre-statut" name="statut" defaultValue={filtres.statut ?? ""}>
          <NativeSelectOption value="">Non closes</NativeSelectOption>
          {STATUTS_TACHE.map((st) => (
            <NativeSelectOption key={st} value={st}>
              {LIBELLES_STATUT_TACHE[st]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {filtres.processus ? (
        <input type="hidden" name="processus" value={filtres.processus} />
      ) : null}
      <label className="flex h-9 items-center gap-2 text-sm">
        <input type="checkbox" name="retard" value="1" defaultChecked={filtres.retard === "1"} />
        En retard seulement
      </label>
      <Button type="submit" variant="outline">
        Filtrer
      </Button>
      {filtresActifs(filtres) ? (
        <Link href={`/taches?vue=${vue}`} className={buttonVariants({ variant: "ghost" })}>
          Réinitialiser
        </Link>
      ) : null}
      <details
        className="group basis-full"
        open={Boolean(filtres.entite || filtres.client || filtres.mandat) || undefined}
      >
        <summary className="text-muted-foreground cursor-pointer text-sm select-none">
          Plus de filtres (entité, n° client, n° mandat)
        </summary>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="filtre-entite">Entité</Label>
            <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {entites.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {ENTITES_UI[e].libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="filtre-client">N° client</Label>
            <Input
              id="filtre-client"
              name="client"
              defaultValue={filtres.client ?? ""}
              placeholder="Z-000123"
              maxLength={20}
              pattern="\s*(?:[Zz]-?)?[0-9]{1,6}\s*"
              title="Numéro de client, par exemple Z-000123 ou 123"
              className="w-32"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="filtre-mandat">N° mandat</Label>
            <Input
              id="filtre-mandat"
              name="mandat"
              defaultValue={filtres.mandat ?? ""}
              placeholder="M-000123"
              maxLength={20}
              pattern="\s*(?:[Mm]-?)?[0-9]{1,6}\s*"
              title="Numéro de mandat, par exemple M-000123 ou 123"
              className="w-32"
            />
          </div>
        </div>
      </details>
    </form>
  );
}
