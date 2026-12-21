import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Gauge, X } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Exporter } from "@/components/ui/exporter";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { requireUser } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import {
  ajouterJours,
  celluleGrille,
  enSousOccupation,
  lireFiltresGrille,
  lundiDe,
  moisPrecedent,
  pourcentCourt,
  SEMAINES_PASSEES,
  semainesGrille,
  taux,
  type FiltresGrille,
} from "@/lib/capacite/regles";
import { chargerDetailSemaine, chargerGrille, peutVoirGrille } from "@/lib/capacite/service";
import { formaterDate } from "@/lib/format";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { heures } from "@/lib/taches/vues";
import { cn } from "@/lib/utils";
import { enregistrerSeuilsChargeAction } from "./actions";

export const metadata: Metadata = { title: "Capacité" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const JOUR_MOIS = new Intl.DateTimeFormat("fr-CH", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});
const MOIS = new Intl.DateTimeFormat("fr-CH", { month: "long", timeZone: "UTC" });

/**
 * Capacité (FMS lot 4, étape 4.1 ; plan § 6) : une grille personnes ×
 * semaines. Passé : taux d'occupation ; en cours et à venir : charge prévue
 * face à la capacité. Direction (`capacite.consulter`) et responsable
 * d'équipe pour son équipe (L4-3) ; `app_capacite` filtre en base.
 */
export default async function PageCapacite({ searchParams }: Props) {
  const utilisateur = await requireUser();
  const recherche = await searchParams;
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresGrille(recherche, aujourdhui);
  const lire = <T,>(fn: Parameters<typeof transactionPour<T>>[1]) =>
    transactionPour(utilisateur.contexte, fn);
  if (!(await lire((tx) => peutVoirGrille(tx, utilisateur.id, utilisateur.permissions)))) {
    redirect("/acces-refuse?permission=capacite.consulter");
  }
  const { message, erreur } = lireRetours(recherche);
  const premiere = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const detailId = premiere(recherche["detail"]);
  const detailSemaine = premiere(recherche["semaine"]);
  const [{ lignes, seuils }, equipes, detail] = await Promise.all([
    lire((tx) => chargerGrille(tx, filtres, aujourdhui)),
    lire((tx) =>
      tx.equipe.findMany({
        where: { actif: true },
        orderBy: [{ entite: { code: "asc" } }, { libelle: "asc" }],
        select: { id: true, libelle: true, entite: { select: { code: true } } },
      }),
    ),
    detailId && detailSemaine && /^\d{4}-\d{2}-\d{2}$/.test(detailSemaine)
      ? lire((tx) =>
          chargerDetailSemaine(tx, detailId, lundiDe(new Date(`${detailSemaine}T00:00:00Z`))),
        )
      : Promise.resolve(null),
  ]);
  const semaines = semainesGrille(filtres.debut);
  const lundiCourant = lundiDe(aujourdhui);
  const precedent = moisPrecedent(aujourdhui);
  const peutExporter = utilisateur.permissions.includes("capacite.exporter");
  const peutParametrer = utilisateur.permissions.includes("cockpit.parametrer");
  const url = (remplacer: Partial<Record<keyof FiltresGrille | "detail" | "semaine", string>>) => {
    const p = new URLSearchParams();
    const valeurs = {
      debut: iso(filtres.debut),
      equipe: filtres.equipe,
      entite: filtres.entite,
      ...remplacer,
    } as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(valeurs)) if (v) p.set(k, v);
    return `/collaborateurs/capacite?${p.toString()}`;
  };
  const personneDetail = lignes.find((l) => l.utilisateurId === detailId);

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("equipe")}
    >
      <EnTeteModule
        module="equipe"
        icone={<Gauge />}
        titre="Capacité"
        description="Semaines passées : heures saisies face à la capacité. Semaine en cours et à venir : charge prévue des tâches face à la capacité. Jours fériés et absences sont déduits ; le motif d'une absence n'apparaît jamais."
        actions={
          peutExporter ? (
            <Exporter
              route="/api/cockpit/capacite/export"
              parametres={{
                debut: iso(filtres.debut),
                equipe: filtres.equipe,
                entite: filtres.entite,
              }}
              description="Une ligne par personne et par semaine. L'export est journalisé."
            />
          ) : null
        }
      />
      <Retours message={message} erreur={erreur} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          method="get"
          className="flex flex-wrap items-end gap-3"
          aria-label="Filtres de la capacité"
        >
          <input type="hidden" name="debut" value={iso(filtres.debut)} />
          <div className="space-y-1.5">
            <Label htmlFor="filtre-entite">Entité</Label>
            <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {ORDRE_ENTITES.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {ENTITES_UI[e].libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-equipe">Équipe</Label>
            <NativeSelect id="filtre-equipe" name="equipe" defaultValue={filtres.equipe ?? ""}>
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {equipes.map((e) => (
                <NativeSelectOption key={e.id} value={e.id}>
                  {e.libelle} ({ENTITES_UI[e.entite.code].libelle})
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit">Filtrer</Button>
        </form>
        <nav aria-label="Semaines" className="flex items-center gap-2">
          <Link
            href={url({ debut: iso(ajouterJours(filtres.debut, -28)) })}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
          >
            <ChevronLeft aria-hidden="true" />4 semaines plus tôt
          </Link>
          <Link
            href={url({ debut: iso(ajouterJours(lundiCourant, -7 * SEMAINES_PASSEES)) })}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
          >
            Aujourd&apos;hui
          </Link>
          <Link
            href={url({ debut: iso(ajouterJours(filtres.debut, 28)) })}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
          >
            4 semaines plus tard
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
      </div>

      {detail && personneDetail && detailSemaine ? (
        <Card aria-labelledby="titre-detail">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>
                <h2 id="titre-detail" className="text-lg">
                  {personneDetail.prenom} {personneDetail.nom} · semaine du{" "}
                  {formaterDate(detail.sommes.semaine)}
                </h2>
              </CardTitle>
              <CardDescription>
                Le détail des heures se lit dans Ma semaine et la validation des temps.
              </CardDescription>
            </div>
            <Link
              href={url({})}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
              aria-label="Fermer le détail"
            >
              <X aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent className="grid gap-6 text-sm md:grid-cols-2">
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1">
              {(
                [
                  ["Capacité", detail.sommes.capacite],
                  ["Jours fériés déduits", detail.sommes.feries],
                  ["Absences déduites", detail.sommes.absences],
                  ["Heures clients validées", detail.sommes.clientsValides],
                  ["Heures clients en attente", detail.sommes.clientsAutres],
                  ["Heures internes validées", detail.sommes.interneValides],
                  ["Heures internes en attente", detail.sommes.interneAutres],
                  ["Charge prévue (tâches)", detail.sommes.prevues],
                ] as const
              ).map(([libelle, minutes]) => (
                <div key={libelle} className="contents">
                  <dt className="text-muted-foreground">{libelle}</dt>
                  <dd className="text-right tabular-nums">
                    {minutes === 0 ? "0 h" : heures(minutes)}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="space-y-2">
              <h3 className="font-medium">Tâches prévues cette semaine</h3>
              {detail.taches.length === 0 ? (
                <p className="text-muted-foreground">
                  Aucune tâche ouverte à échéance que vous puissiez ouvrir.
                </p>
              ) : (
                <ul className="divide-y">
                  {detail.taches.map((t) => (
                    <li key={t.id} className="flex justify-between gap-3 py-1.5">
                      <Link href={`/taches/${t.id}`} className="hover:underline">
                        {t.titre}
                      </Link>
                      <span className="text-muted-foreground whitespace-nowrap">
                        {t.dureePrevueMinutes ? heures(t.dureePrevueMinutes) : "sans temps prévu"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {detail.nonListees > 0 ? (
                <p className="text-muted-foreground">
                  Charge d&apos;autres tâches, non listées : {heures(detail.nonListees)}. Elles
                  restent à leur responsable et à leur auteur.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="overflow-x-auto rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
        {lignes.length === 0 ? (
          <p className="text-muted-foreground p-6 text-sm">Personne à afficher avec ces filtres.</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">
              Capacité par personne et par semaine, du {formaterDate(filtres.debut)}
            </caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="sticky left-0 bg-white px-3 py-2 text-left font-medium">
                  Collaborateur
                </th>
                {semaines.map((s) => (
                  <th
                    key={iso(s)}
                    scope="col"
                    className={cn(
                      "px-2 py-2 text-center font-medium whitespace-nowrap",
                      iso(s) === iso(lundiCourant) && "bg-(--mt)",
                    )}
                  >
                    {JOUR_MOIS.format(s)}
                    {iso(s) === iso(lundiCourant) ? (
                      <span className="block text-xs font-normal">en cours</span>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const sous = enSousOccupation(l.moisPrecedent, seuils);
                return (
                  <tr key={l.utilisateurId} className="border-b last:border-0">
                    <th
                      scope="row"
                      className="sticky left-0 bg-white px-3 py-2 text-left font-normal"
                    >
                      <span className="block font-medium whitespace-nowrap">
                        {l.nom} {l.prenom}
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        {l.equipe ?? "Sans équipe"}
                      </span>
                      {sous ? (
                        <Badge
                          variant="outline"
                          className="mt-1 border-sky-400 bg-sky-50 text-sky-900"
                        >
                          Sous-occupé en {MOIS.format(precedent.du)} ·{" "}
                          {pourcentCourt(
                            taux(l.moisPrecedent, { valideesSeules: true }).occupation,
                          )}
                        </Badge>
                      ) : null}
                    </th>
                    {semaines.map((s) => {
                      const somme = l.semaines.get(iso(s));
                      if (!somme) return <td key={iso(s)} />;
                      const c = celluleGrille(somme, s, aujourdhui, seuils);
                      const sansCapacite = somme.capacite === 0;
                      const libelle = sansCapacite
                        ? "aucune capacité (absence, jours fériés ou sans contrat)"
                        : `${c.nature === "realise" ? "occupation" : "charge prévue"} ${pourcentCourt(c.part)}${c.surcharge ? ", surcharge" : ""}`;
                      return (
                        <td key={iso(s)} className="px-1 py-1 text-center">
                          <Link
                            href={url({ detail: l.utilisateurId, semaine: iso(s) })}
                            aria-label={`${l.prenom} ${l.nom}, semaine du ${formaterDate(s)} : ${libelle}`}
                            className={cn(
                              "block rounded-md px-1.5 py-1.5 tabular-nums hover:ring-2 hover:ring-(--m)",
                              sansCapacite
                                ? "text-muted-foreground"
                                : c.surcharge
                                  ? "bg-red-100 font-semibold text-red-900"
                                  : c.nature === "realise"
                                    ? "bg-muted"
                                    : "bg-(--mt)",
                            )}
                          >
                            {sansCapacite ? "—" : pourcentCourt(c.part)}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        Gris : occupation réalisée (seules les heures validées comptent pour un mois clos). Couleur
        : charge prévue. Rouge : surcharge, au-delà de {pourcentCourt(seuils.surcharge)} de la
        capacité. « Sous-occupé » : taux d&apos;occupation du mois clos sous{" "}
        {pourcentCourt(seuils.sousOccupation)}. Cible du taux productif :{" "}
        {pourcentCourt(seuils.cibleProductif)}.
      </p>

      <section
        id="seuils"
        aria-labelledby="titre-seuils"
        className="rounded-xl border bg-white p-4"
      >
        <h2 id="titre-seuils" className="font-medium">
          Seuils de charge
        </h2>
        {peutParametrer ? (
          <form
            action={enregistrerSeuilsChargeAction}
            className="mt-4 flex flex-wrap items-end gap-4"
            aria-label="Seuils de charge"
          >
            {(
              [
                ["surcharge", "Surcharge (%)", seuils.surcharge],
                ["sousOccupation", "Sous-occupation (%)", seuils.sousOccupation],
                ["cibleProductif", "Cible du taux productif (%)", seuils.cibleProductif],
              ] as const
            ).map(([nom, libelle, valeur]) => (
              <div key={nom} className="space-y-2">
                <Label htmlFor={`seuil-${nom}`}>{libelle}</Label>
                <Input
                  id={`seuil-${nom}`}
                  name={nom}
                  type="number"
                  min={1}
                  max={500}
                  required
                  defaultValue={Math.round(valeur * 100)}
                  className="w-28"
                />
              </div>
            ))}
            <Button type="submit">Enregistrer les seuils</Button>
          </form>
        ) : (
          <p className="mt-2 text-sm">
            Surcharge au-delà de {pourcentCourt(seuils.surcharge)}, sous-occupation sous{" "}
            {pourcentCourt(seuils.sousOccupation)}, cible du taux productif{" "}
            {pourcentCourt(seuils.cibleProductif)}.
          </p>
        )}
      </section>
    </section>
  );
}
