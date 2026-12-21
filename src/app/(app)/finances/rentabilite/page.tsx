import type { Metadata } from "next";
import { TrendingUp } from "lucide-react";
import Link from "next/link";
import { enregistrerSeuilsAction } from "@/app/(app)/finances/actions-seuils";
import { lireRetours, Retours } from "@/components/administration/retours";
import { OngletsFinances } from "@/components/finances/onglets-finances";
import { Input } from "@/components/ui/input";
import { chf, heures, PastilleEtat } from "@/components/finances/rentabilite";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { PLAFOND_EXPORT } from "@/lib/export";
import { indicateurs, lireFiltresRentabilite, pourcent } from "@/lib/finances/regles";
import { chargerPortefeuille, chargerReglageSeuils, lire } from "@/lib/finances/service";
import { LIBELLES_MODE_FACTURATION } from "@/lib/mandats/regles";
import { aujourdhuiUtc } from "@/lib/taches/regles";

export const metadata: Metadata = { title: "Rentabilité des mandats" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Rentabilité des mandats sur l'année civile (FMS lot 3, étape 3.3 ;
 * docs/plans/fms-lot-3.md § 6) : budget, heures validées, valeur du temps,
 * honoraires, coût interne, marge, réalisation, état du budget. Direction
 * (`rentabilite.consulter`, L3-3) ; la base calcule (app_rentabilite_mandats).
 */
export default async function PageRentabilite({ searchParams }: Props) {
  const { utilisateur } = await exiger("rentabilite.consulter", "/finances/rentabilite");
  const recherche = await searchParams;
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresRentabilite(recherche, aujourdhui);
  const { message, erreur } = lireRetours(recherche);
  const [lignes, reglage] = await lire(utilisateur, (tx) =>
    Promise.all([chargerPortefeuille(tx, filtres, PLAFOND_EXPORT), chargerReglageSeuils(tx)]),
  );
  const peutParametrer = utilisateur.permissions.includes("finances.parametrer");
  const somme = (f: (l: (typeof lignes)[number]) => number | null) =>
    lignes.reduce((t, l) => t + (f(l) ?? 0), 0);
  const total = {
    minutesValidees: somme((l) => l.sommes.minutesValidees),
    minutesSoumises: somme((l) => l.sommes.minutesSoumises),
    valeurTemps: somme((l) => l.sommes.valeurTemps),
    minutesSansTarif: somme((l) => l.sommes.minutesSansTarif),
    coutInterne: somme((l) => l.sommes.coutInterne),
    minutesSansCout: somme((l) => l.sommes.minutesSansCout),
    honoraires: somme((l) => l.sommes.honoraires),
  };
  const totalInd = indicateurs(total, { minutes: null, montant: null });
  const anneeCourante = aujourdhui.getUTCFullYear();
  const annees = Array.from({ length: 5 }, (_, i) => anneeCourante - i);
  if (!annees.includes(filtres.annee)) annees.push(filtres.annee);
  const parametres = {
    annee: String(filtres.annee),
    ...(filtres.entite ? { entite: filtres.entite } : {}),
    ...(filtres.depassement ? { depassement: "1" } : {}),
  };

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="gestion"
        icone={<TrendingUp />}
        titre="Rentabilité des mandats"
        description="Heures validées, valeur du temps, honoraires facturés, coût interne et marge de chaque mandat, sur l'année civile."
        actions={
          utilisateur.permissions.includes("finances.exporter") ? (
            <Exporter
              route="/api/finances/rentabilite/export"
              parametres={parametres}
              description={`Les ${PLAFOND_EXPORT} premiers mandats au plus.`}
            />
          ) : null
        }
      />
      <OngletsFinances actif="rentabilite" permissions={utilisateur.permissions} />
      <Retours message={message} erreur={erreur} />

      <form className="flex flex-wrap items-end gap-3" aria-label="Filtres de la rentabilité">
        <div className="space-y-1.5">
          <Label htmlFor="filtre-annee">Année</Label>
          <NativeSelect id="filtre-annee" name="annee" defaultValue={String(filtres.annee)}>
            {annees.map((a) => (
              <NativeSelectOption key={a} value={String(a)}>
                {a}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filtre-entite">Entité</Label>
          <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
            <NativeSelectOption value="">Toutes</NativeSelectOption>
            {ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e)).map((e) => (
              <NativeSelectOption key={e} value={e}>
                {ENTITES_UI[e].libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Checkbox
            id="filtre-depassement"
            name="depassement"
            value="1"
            defaultChecked={filtres.depassement === true}
          />
          <Label htmlFor="filtre-depassement">
            À {Math.round(reglage.avertissement * 100)} % du budget ou plus
          </Label>
        </div>
        <Button type="submit" variant="outline">
          Afficher
        </Button>
      </form>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(
          [
            ["Heures validées", heures(total.minutesValidees)],
            ["Valeur du temps", chf(total.valeurTemps)],
            ["Honoraires facturés", chf(total.honoraires)],
            ["Coût interne", chf(total.coutInterne)],
            ["Marge", chf(totalInd.marge), `${pourcent(totalInd.margePourcent)} des honoraires`],
          ] as [string, string, string?][]
        ).map(([t, v, aide]) => (
          <div key={t} className="rounded-xl border bg-white px-4 py-3">
            <dt className="text-muted-foreground text-xs">{t}</dt>
            <dd className="text-lg font-semibold whitespace-nowrap tabular-nums">{v}</dd>
            {aide ? <dd className="text-muted-foreground text-xs">{aide}</dd> : null}
          </div>
        ))}
      </dl>
      {total.minutesSansTarif > 0 || total.minutesSansCout > 0 ? (
        <p className="text-sm text-amber-900">
          {total.minutesSansTarif > 0
            ? `${heures(total.minutesSansTarif)} sans tarif (non valorisées). `
            : ""}
          {total.minutesSansCout > 0
            ? `${heures(total.minutesSansCout)} sans coût horaire (coût interne sous-estimé).`
            : ""}
        </p>
      ) : null}

      {lignes.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border bg-white p-6 text-sm">
          Aucun mandat pour ces filtres.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[72rem] text-sm">
            <caption className="sr-only">Rentabilité {filtres.annee}</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                {[
                  ["Mandat", ""],
                  ["Responsable", ""],
                  ["Heures (budget)", "text-right"],
                  ["Valeur du temps", "text-right"],
                  ["Honoraires", "text-right"],
                  ["Coût interne", "text-right"],
                  ["Marge", "text-right"],
                  ["Réalisation", "text-right"],
                  ["Budget", ""],
                ].map(([t, c]) => (
                  <th key={t} scope="col" className={`px-3 py-2 font-medium ${c}`}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map(({ mandat: m, budget: b, sommes: s, indicateurs: i }) => {
                const r = m.membres[0]?.utilisateur;
                return (
                  <tr key={m.id} className="border-t align-top">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      <Link
                        href={`/mandats/${m.id}?onglet=finances&annee=${filtres.annee}`}
                        className="font-medium hover:underline"
                      >
                        {m.numero}
                      </Link>
                      <span className="text-muted-foreground block text-xs">
                        {m.client.nom}
                        {m.modeFacturation
                          ? ` · ${LIBELLES_MODE_FACTURATION[m.modeFacturation]}`
                          : ""}
                      </span>
                    </th>
                    <td className="px-3 py-2">{r ? `${r.prenom} ${r.nom}` : "—"}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {heures(s.minutesValidees)}
                      <span className="text-muted-foreground block text-xs">
                        {b.minutes !== null ? `sur ${heures(b.minutes)}` : "sans budget"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {chf(s.valeurTemps)}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {chf(s.honoraires)}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {chf(s.coutInterne)}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {chf(i.marge)}
                      <span className="text-muted-foreground block text-xs">
                        {pourcent(i.margePourcent)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{pourcent(i.realisation)}</td>
                    <td className="px-3 py-2">
                      <PastilleEtat etat={i.etat} seuils={reglage} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <section
        id="seuils"
        aria-labelledby="titre-seuils"
        className="rounded-xl border bg-white p-4"
      >
        <h2 id="titre-seuils" className="font-medium">
          Seuils de dépassement
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Chaque matin, un mandat qui franchit un seuil (heures validées ou valeur du temps face au
          budget de l&apos;année) reçoit sa pastille et, si la case est cochée, une tâche à son
          responsable, une seule fois par année et par seuil.
        </p>
        {peutParametrer ? (
          <form
            action={enregistrerSeuilsAction}
            className="mt-4 flex flex-wrap items-end gap-4"
            aria-label="Seuils de dépassement"
          >
            {(
              [
                ["avertissement", "Avertissement (%)", reglage.avertissement, "tacheAvertissement"],
                ["depassement", "Dépassement (%)", reglage.depassement, "tacheDepassement"],
              ] as const
            ).map(([code, libelle, valeur, tache]) => (
              <div key={code} className="space-y-2">
                <Label htmlFor={`seuil-${code}`}>{libelle}</Label>
                <Input
                  id={`seuil-${code}`}
                  name={code}
                  type="number"
                  min={1}
                  max={500}
                  required
                  defaultValue={Math.round(valeur * 100)}
                  className="w-28"
                />
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`tache-${code}`}
                    name={tache}
                    defaultChecked={reglage.taches[code]}
                  />
                  <Label htmlFor={`tache-${code}`} className="font-normal">
                    Créer une tâche
                  </Label>
                </div>
              </div>
            ))}
            <Button type="submit">Enregistrer les seuils</Button>
          </form>
        ) : (
          <p className="mt-2 text-sm">
            Avertissement à {Math.round(reglage.avertissement * 100)} %, dépassement à{" "}
            {Math.round(reglage.depassement * 100)} %.
          </p>
        )}
      </section>
    </section>
  );
}
