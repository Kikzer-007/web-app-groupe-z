import type { Metadata } from "next";
import { PiggyBank } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { OngletsFinances } from "@/components/finances/onglets-finances";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { PLAFOND_EXPORT } from "@/lib/export";
import { formaterMontant } from "@/lib/format";
import { heuresEnTexte, lireFiltresBudgets, tarifRetenu, totalBudget } from "@/lib/finances/regles";
import { chargerBudgets, lire } from "@/lib/finances/service";
import { LIBELLES_MODE_FACTURATION } from "@/lib/mandats/regles";
import { aujourdhuiUtc } from "@/lib/taches/regles";

export const metadata: Metadata = { title: "Budgets des mandats" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const chf = (v: { toString(): string } | number | null) =>
  v === null ? "—" : formaterMontant(Number(v.toString()), { devise: true });

/**
 * Budgets de tous les mandats pour une année (FMS lot 3, étape 3.0 ;
 * docs/plans/fms-lot-3.md § 6) : une ligne par mandat et prestation, totaux,
 * export. Direction (`budget.gerer`) ; la saisie se fait dans l'onglet
 * Finances de chaque mandat.
 */
export default async function PageBudgets({ searchParams }: Props) {
  const { utilisateur } = await exiger("budget.gerer", "/finances/budgets");
  const recherche = await searchParams;
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresBudgets(recherche, aujourdhui);
  const lignes = await lire(utilisateur, (tx) => chargerBudgets(tx, filtres, PLAFOND_EXPORT));
  const total = totalBudget(lignes);
  const mandats = new Set(lignes.map((l) => l.mandat.id)).size;
  const anneeCourante = aujourdhui.getUTCFullYear();
  const annees = Array.from({ length: 5 }, (_, i) => anneeCourante + 1 - i);
  if (!annees.includes(filtres.annee)) annees.push(filtres.annee);
  const parametres = {
    annee: String(filtres.annee),
    ...(filtres.entite ? { entite: filtres.entite } : {}),
  };

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="gestion"
        icone={<PiggyBank />}
        titre="Budgets des mandats"
        description="Heures et honoraires prévus par mandat et par prestation, pour l'année civile. Le budget se saisit dans l'onglet Finances de chaque mandat."
        actions={
          utilisateur.permissions.includes("finances.exporter") ? (
            <Exporter
              route="/api/finances/budgets/export"
              parametres={parametres}
              description={`Les ${PLAFOND_EXPORT} premières lignes au plus.`}
            />
          ) : null
        }
      />
      <OngletsFinances actif="budgets" permissions={utilisateur.permissions} />

      <form className="flex flex-wrap items-end gap-3" aria-label="Filtres des budgets">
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
        <Button type="submit" variant="outline">
          Afficher
        </Button>
      </form>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Mandats budgétés", String(mandats)],
          ["Heures budgétées", total.minutes ? `${heuresEnTexte(total.minutes)} h` : "—"],
          ["Honoraires prévus", total.montant ? chf(total.montant) : "—"],
        ].map(([t, v]) => (
          <div key={t} className="rounded-xl border bg-white px-4 py-3">
            <dt className="text-muted-foreground text-xs">{t}</dt>
            <dd className="text-xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {lignes.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border bg-white p-6 text-sm">
          Aucun budget pour {filtres.annee}. Ouvrez un mandat, onglet Finances, pour en saisir un.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[56rem] text-sm">
            <caption className="sr-only">Budgets {filtres.annee}</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Mandat
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Responsable
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Prestation
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Heures
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Honoraires prévus
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Tarif horaire
                </th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const r = l.mandat.membres[0]?.utilisateur;
                const tarif = tarifRetenu(l, l.prestation);
                return (
                  <tr key={l.id} className="border-t align-top">
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      <Link
                        href={`/mandats/${l.mandat.id}?onglet=finances&annee=${l.annee}`}
                        className="font-medium hover:underline"
                      >
                        {l.mandat.numero}
                      </Link>
                      <span className="text-muted-foreground block text-xs">
                        {l.mandat.client.nom}
                        {l.mandat.modeFacturation
                          ? ` · ${LIBELLES_MODE_FACTURATION[l.mandat.modeFacturation]}`
                          : ""}
                      </span>
                    </th>
                    <td className="px-2 py-2">{r ? `${r.prenom} ${r.nom}` : "—"}</td>
                    <td className="px-2 py-2">{l.prestation?.libelle ?? "Tout le mandat"}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {l.minutes === null ? "—" : `${heuresEnTexte(l.minutes)} h`}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{chf(l.montant)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{chf(tarif)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
