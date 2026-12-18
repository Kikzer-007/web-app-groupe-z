import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { CalendrierMois } from "@/components/echeances/calendrier-mois";
import { DetailEcheance } from "@/components/echeances/detail-echeance";
import { FormulaireEcheance } from "@/components/echeances/formulaire-echeance";
import { ListeEcheances } from "@/components/echeances/liste-echeances";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EnTeteModule, couleursModule } from "@/components/ui/module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { Exporter } from "@/components/ui/exporter";
import { exiger } from "@/lib/authz";
import {
  cleMois,
  LIBELLES_STATUT_ECHEANCE,
  LIBELLES_TYPE_ECHEANCE,
  libelleMois,
  lireMois,
  moisVoisin,
  schemaFiltresEcheances,
  STATUTS_ECHEANCE,
  TYPES_ECHEANCE,
} from "@/lib/echeances/regles";
import {
  chargerEcheance,
  chargerEcheancesListe,
  chargerEcheancesMois,
} from "@/lib/echeances/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { chargerCollaborateurs } from "@/lib/taches/service";
import { creerEcheanceAction, modifierEcheanceAction } from "./actions";

export const metadata: Metadata = { title: "Échéances" };

const schemaRecherche = schemaFiltresEcheances.extend({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Calendrier des échéances de mes entités : vue mois ou liste, filtres
 * (entité, type, responsable, statut), création, détail avec modification et
 * état des relances. Tout fonctionne sans JavaScript.
 */
export default async function PageEcheances({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("echeance.gerer", "/echeances");
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const aujourdhui = aujourdhuiUtc();
  const mois = recherche.mois ?? cleMois(aujourdhui);
  const filtres = {
    entite: recherche.entite,
    type: recherche.type,
    responsable: recherche.responsable,
    statut: recherche.statut,
  };
  const requete = new URLSearchParams({
    vue: recherche.vue,
    ...(recherche.vue === "mois" ? { mois } : {}),
    ...Object.fromEntries(
      Object.entries(filtres).filter((e): e is [string, string] => typeof e[1] === "string"),
    ),
  });
  const base = `/echeances?${requete.toString()}`;
  const lienDetail = (id: string) => `${base}&echeance=${id}`;
  const retour = recherche.echeance ? lienDetail(recherche.echeance) : base;

  const [echeances, detail, collaborateurs] = await Promise.all([
    recherche.vue === "mois"
      ? chargerEcheancesMois(db, utilisateur, filtres, mois)
      : chargerEcheancesListe(db, utilisateur, filtres, aujourdhui),
    recherche.echeance ? chargerEcheance(db, recherche.echeance) : Promise.resolve(null),
    chargerCollaborateurs(db),
  ]);
  const { annee, mois: numero } = lireMois(mois);
  const lienMois = (cle: string) => {
    const q = new URLSearchParams(requete);
    q.set("mois", cle);
    q.set("vue", "mois");
    return `/echeances?${q.toString()}`;
  };

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-6xl space-y-6"
      style={couleursModule("echeances")}
    >
      <EnTeteModule
        module="echeances"
        icone={<CalendarDays />}
        titre="Échéances"
        description="Les échéances de vos entités. Le client et le collaborateur responsable sont relancés automatiquement."
        actions={
          <>
            {utilisateur.permissions.includes("echeance.exporter") ? (
              <Exporter
                route="/api/echeances/export"
                parametres={requete}
                description={
                  recherche.vue === "mois"
                    ? "Le mois affiché, avec les filtres. L'export est journalisé."
                    : undefined
                }
              />
            ) : null}
            <a href="#nouvelle-echeance" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Nouvelle échéance
            </a>
          </>
        }
      />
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
        action="/echeances"
        aria-label="Filtres des échéances"
        className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5"
      >
        <div className="space-y-1">
          <Label htmlFor="filtre-vue">Vue</Label>
          <NativeSelect id="filtre-vue" name="vue" defaultValue={recherche.vue}>
            <NativeSelectOption value="mois">Mois</NativeSelectOption>
            <NativeSelectOption value="liste">Liste</NativeSelectOption>
          </NativeSelect>
        </div>
        {recherche.vue === "mois" ? <input type="hidden" name="mois" value={mois} /> : null}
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
          <Label htmlFor="filtre-type">Type</Label>
          <NativeSelect id="filtre-type" name="type" defaultValue={filtres.type ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {TYPES_ECHEANCE.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {LIBELLES_TYPE_ECHEANCE[t]}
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
          <Label htmlFor="filtre-statut">Statut</Label>
          <NativeSelect id="filtre-statut" name="statut" defaultValue={filtres.statut ?? ""}>
            <NativeSelectOption value="">
              {recherche.vue === "mois" ? "Tous" : "Ouvertes à venir"}
            </NativeSelectOption>
            {STATUTS_ECHEANCE.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {LIBELLES_STATUT_ECHEANCE[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit">Filtrer</Button>
      </form>

      {recherche.vue === "mois" ? (
        <div className="space-y-3">
          <nav aria-label="Navigation par mois" className="flex items-center justify-between gap-2">
            <h2 className="text-2xl capitalize">{libelleMois(annee, numero)}</h2>
            <div className="flex items-center gap-1">
              <Link
                href={lienMois(moisVoisin(mois, -1))}
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "bg-white",
                })}
              >
                <ChevronLeft aria-hidden="true" />
                Mois précédent
              </Link>
              {mois === cleMois(aujourdhui) ? null : (
                <Link
                  href={lienMois(cleMois(aujourdhui))}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  Ce mois-ci
                </Link>
              )}
              <Link
                href={lienMois(moisVoisin(mois, 1))}
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "bg-white",
                })}
              >
                Mois suivant
                <ChevronRight aria-hidden="true" />
              </Link>
            </div>
          </nav>
          <CalendrierMois
            mois={mois}
            echeances={echeances}
            aujourdhui={aujourdhui.toISOString().slice(0, 10)}
            lienDetail={lienDetail}
          />
        </div>
      ) : (
        <div className="rounded-2xl bg-white px-5 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
          <ListeEcheances
            echeances={echeances}
            lienDetail={lienDetail}
            vide="Aucune échéance à venir."
          />
        </div>
      )}

      {detail ? (
        <DetailEcheance
          echeance={detail}
          retour={retour}
          action={modifierEcheanceAction}
          collaborateurs={collaborateurs}
        />
      ) : recherche.echeance ? (
        <p role="alert" className="text-danger text-sm">
          Échéance introuvable ou hors de vos entités.
        </p>
      ) : null}

      <Card id="nouvelle-echeance" className="scroll-mt-24">
        <CardHeader>
          <CardTitle>Nouvelle échéance</CardTitle>
          <CardDescription>
            Les relances sont planifiées à la création (J-30, J-10, J-3 pour le client ; J-7 et jour
            J pour le collaborateur) et recalculées si la date change.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormulaireEcheance
            action={creerEcheanceAction}
            retour={base}
            entites={utilisateur.entites}
            collaborateurs={collaborateurs}
            responsableParDefaut={utilisateur.id}
          />
        </CardContent>
      </Card>
    </section>
  );
}
