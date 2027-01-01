import type { Metadata } from "next";
import { Receipt } from "lucide-react";
import Link from "next/link";
import { lireRetours, Retours } from "@/components/administration/retours";
import {
  BoutonsStatut,
  chf,
  FormulaireHonoraire,
  PastilleStatut,
  periode,
} from "@/components/finances/honoraires";
import { OngletsFinances } from "@/components/finances/onglets-finances";
import { Button } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { PLAFOND_EXPORT } from "@/lib/export";
import { formaterDate } from "@/lib/format";
import {
  LIBELLES_STATUT_HONORAIRE,
  lireFiltresHonoraires,
  totalHonoraires,
} from "@/lib/finances/regles";
import { chargerHonoraires, lire } from "@/lib/finances/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Honoraires facturés" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Honoraires facturés de l'année (FMS lot 3, étape 3.1 ; docs/plans/fms-lot-3.md
 * § 6) : liste filtrable, saisie par numéro de mandat, encaissement et
 * annulation, export. Direction et back-office (`honoraire.saisir`, L3-2).
 */
export default async function PageHonoraires({ searchParams }: Props) {
  const { utilisateur } = await exiger("honoraire.saisir", "/finances/honoraires");
  const recherche = await searchParams;
  const { message, erreur } = lireRetours(recherche);
  const aujourdhui = aujourdhuiUtc();
  const filtres = lireFiltresHonoraires(recherche, aujourdhui);
  const lignes = await lire(utilisateur, (tx) => chargerHonoraires(tx, filtres, PLAFOND_EXPORT));
  const total = totalHonoraires(lignes);
  const encaisse = totalHonoraires(lignes.filter((l) => l.statut === "encaisse"));
  const anneeCourante = aujourdhui.getUTCFullYear();
  const annees = Array.from({ length: 5 }, (_, i) => anneeCourante - i);
  if (!annees.includes(filtres.annee)) annees.push(filtres.annee);
  const parametres = {
    annee: String(filtres.annee),
    ...(filtres.entite ? { entite: filtres.entite } : {}),
    ...(filtres.statut ? { statut: filtres.statut } : {}),
  };

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="gestion"
        icone={<Receipt />}
        titre="Honoraires facturés"
        description="Factures et notes de crédit hors TVA, par date de facture. La facture se fait dans le logiciel de facturation ; ici, sa trace pour le suivi des mandats."
        actions={
          utilisateur.permissions.includes("finances.exporter") ? (
            <Exporter
              route="/api/finances/honoraires/export"
              parametres={parametres}
              description={`Les ${PLAFOND_EXPORT} premières lignes au plus.`}
            />
          ) : null
        }
      />
      <OngletsFinances actif="honoraires" permissions={utilisateur.permissions} />
      <Retours message={message} erreur={erreur} />

      <form className="flex flex-wrap items-end gap-3" aria-label="Filtres des honoraires">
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
        <div className="space-y-1.5">
          <Label htmlFor="filtre-statut">Statut</Label>
          <NativeSelect id="filtre-statut" name="statut" defaultValue={filtres.statut ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {(["facture", "encaisse", "annule"] as const).map((s) => (
              <NativeSelectOption key={s} value={s}>
                {LIBELLES_STATUT_HONORAIRE[s]}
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
          ["Facturé (hors annulés)", lignes.length ? chf(total) : "—"],
          ["Dont encaissé", lignes.length ? chf(encaisse) : "—"],
          ["Factures", String(lignes.filter((l) => l.statut !== "annule").length)],
        ].map(([t, v]) => (
          <div key={t} className="rounded-xl border bg-white px-4 py-3">
            <dt className="text-muted-foreground text-xs">{t}</dt>
            <dd className="text-xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <details className="rounded-xl border bg-white p-4">
        <summary className="cursor-pointer font-medium">Saisir un honoraire</summary>
        <div className="mt-4">
          <FormulaireHonoraire prefixe="liste" retour="liste" titre="Nouvel honoraire" />
          <p className="text-muted-foreground mt-2 text-xs">
            Pour choisir la prestation, saisissez depuis l&apos;onglet Finances du mandat. Une note
            de crédit se saisit en négatif.
          </p>
        </div>
      </details>

      {lignes.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border bg-white p-6 text-sm">
          Aucun honoraire pour ces filtres.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[60rem] text-sm">
            <caption className="sr-only">Honoraires facturés {filtres.annee}</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Date
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Mandat
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  N° de facture
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Prestation
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Montant HT
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Statut
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const nom = `${formaterDate(l.dateFacture)}${l.numeroFacture ? `, ${l.numeroFacture}` : ""}`;
                return (
                  <tr key={l.id} className="border-t align-top">
                    <td className="px-4 py-2 tabular-nums">
                      {formaterDate(l.dateFacture)}
                      {periode(l) ? (
                        <span className="text-muted-foreground block text-xs">{periode(l)}</span>
                      ) : null}
                    </td>
                    <th scope="row" className="px-2 py-2 text-left font-normal">
                      {l.mandat ? (
                        <>
                          <Link
                            href={`/mandats/${l.mandat.id}?onglet=finances&annee=${filtres.annee}`}
                            className="font-medium hover:underline"
                          >
                            {l.mandat.numero}
                          </Link>
                          <span className="text-muted-foreground block text-xs">
                            {l.mandat.client.nom}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Client effacé</span>
                      )}
                    </th>
                    <td className="px-2 py-2 whitespace-nowrap">{l.numeroFacture ?? "—"}</td>
                    <td className="px-2 py-2">{l.prestation?.libelle ?? "Tout le mandat"}</td>
                    <td
                      className={cn(
                        "px-2 py-2 text-right whitespace-nowrap tabular-nums",
                        l.statut === "annule" && "text-muted-foreground line-through",
                      )}
                    >
                      {chf(l.montant)}
                    </td>
                    <td className="px-2 py-2">
                      <PastilleStatut statut={l.statut} />
                    </td>
                    <td className="px-4 py-2">
                      {l.mandat ? (
                        <BoutonsStatut
                          id={l.id}
                          statut={l.statut}
                          annee={filtres.annee}
                          retour="liste"
                          libelle={`Statut de la facture du ${nom}`}
                          nom={nom}
                        />
                      ) : null}
                    </td>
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
