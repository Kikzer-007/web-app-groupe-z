import type { Metadata } from "next";
import Link from "next/link";
import { ChartGantt } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { exiger } from "@/lib/authz";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  compterAvancement,
  ETATS_ETAPE,
  LIBELLES_ETAT_ETAPE,
  lireFiltresAvancement,
  parametresAvancement,
  SIGLES_ETAT_ETAPE,
  type EtatEtape,
} from "@/lib/processus/avancement";
import { libellePeriode, LIBELLES_STATUT_PROCESSUS } from "@/lib/processus/regles";
import { chargerAvancement, chargerModelesSuivis, lire } from "@/lib/processus/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Avancement des processus" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const COULEURS: Readonly<Record<EtatEtape, string>> = {
  fait: "bg-emerald-100 text-emerald-900 border-emerald-300",
  en_cours: "bg-sky-100 text-sky-900 border-sky-300",
  a_faire: "bg-white text-foreground border-border",
  en_retard: "bg-red-100 text-red-900 border-red-300",
  chez_client: "bg-amber-100 text-amber-900 border-amber-300",
  en_attente: "bg-muted text-muted-foreground border-border",
  annulee: "bg-muted text-muted-foreground border-border line-through",
  absente: "bg-transparent text-muted-foreground border-dashed border-border",
};

function Pastille({ etat }: { etat: EtatEtape }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-full border text-xs font-semibold",
        COULEURS[etat],
      )}
    >
      {SIGLES_ETAT_ETAPE[etat]}
    </span>
  );
}

/**
 * Avancement des processus (FMS lot 2, étape 2.4, écran 5) : pour un modèle,
 * une ligne par mandat et période, une colonne par étape. Visible avec le
 * module Mandats ; la RLS borne les lignes.
 */
export default async function PageAvancement({ searchParams }: Props) {
  const { utilisateur } = await exiger("mandat.consulter", "/processus");
  const filtres = lireFiltresAvancement(await searchParams);
  const aujourdhui = aujourdhuiUtc();

  const donnees = await lire(utilisateur, async (tx) => {
    const modeles = await chargerModelesSuivis(tx);
    const modele = modeles.find((m) => m.id === filtres.modele) ?? modeles[0] ?? null;
    if (!modele) return null;
    const periodes = await tx.processus.findMany({
      where: { modeleId: modele.id },
      distinct: ["periode"],
      select: { periode: true },
      orderBy: { periode: "desc" },
    });
    const responsables = await tx.mandatMembre.findMany({
      where: { role: "responsable", mandat: { processus: { some: { modeleId: modele.id } } } },
      distinct: ["utilisateurId"],
      select: { utilisateur: { select: { id: true, prenom: true, nom: true } } },
    });
    const lignes = await chargerAvancement(tx, modele.id, filtres, { aujourdhui });
    return { modeles, modele, periodes, responsables, lignes };
  });

  const peutExporter = utilisateur.permissions.includes("tache.exporter");

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="mandats"
        icone={<ChartGantt />}
        titre="Avancement des processus"
        description="Qui en est où : une ligne par mandat et période, une colonne par étape du modèle."
        actions={
          donnees && peutExporter ? (
            <Exporter
              route="/api/processus/export"
              parametres={{ ...parametresAvancement(filtres), modele: donnees.modele.id }}
            />
          ) : null
        }
      />

      {!donnees ? (
        <Card>
          <CardContent className="text-muted-foreground py-6 text-sm">
            Aucun processus lancé pour l&apos;instant. Un processus se lance depuis la fiche
            d&apos;un mandat, onglet « Tâches et échéances ».
          </CardContent>
        </Card>
      ) : (
        <>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="filtre-modele">Modèle</Label>
              <NativeSelect
                id="filtre-modele"
                name="modele"
                defaultValue={donnees.modele.id}
                className="min-w-64"
              >
                {donnees.modeles.map((m) => (
                  <NativeSelectOption key={m.id} value={m.id}>
                    {m.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="filtre-periode">Période</Label>
              <NativeSelect
                id="filtre-periode"
                name="periode"
                defaultValue={filtres.periode ?? ""}
                className="min-w-44"
              >
                <NativeSelectOption value="">Toutes</NativeSelectOption>
                {donnees.periodes.map(({ periode }) => (
                  <NativeSelectOption key={periode} value={periode}>
                    {libellePeriode(periode)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="filtre-responsable">Responsable du mandat</Label>
              <NativeSelect
                id="filtre-responsable"
                name="responsable"
                defaultValue={filtres.responsable ?? ""}
                className="min-w-48"
              >
                <NativeSelectOption value="">Tous</NativeSelectOption>
                {donnees.responsables.map(({ utilisateur: u }) => (
                  <NativeSelectOption key={u.id} value={u.id}>
                    {u.prenom} {u.nom}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="retard"
                value="1"
                defaultChecked={filtres.retard === "1"}
              />
              En retard seulement
            </label>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="statut"
                value="tous"
                defaultChecked={filtres.statut === "tous"}
              />
              Terminés et annulés compris
            </label>
            <Button type="submit">Afficher</Button>
            {filtres.periode || filtres.responsable || filtres.retard || filtres.statut ? (
              <Link
                href={`/processus?modele=${donnees.modele.id}`}
                className={buttonVariants({ variant: "ghost" })}
              >
                Réinitialiser
              </Link>
            ) : null}
          </form>

          <ul
            aria-label="Légende"
            className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-2 text-xs"
          >
            {ETATS_ETAPE.map((e) => (
              <li key={e} className="flex items-center gap-1.5">
                <Pastille etat={e} />
                {LIBELLES_ETAT_ETAPE[e]}
              </li>
            ))}
          </ul>

          {donnees.lignes.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun processus ne correspond à ces filtres.
            </p>
          ) : (
            <div className="border-border overflow-x-auto rounded-xl border bg-white">
              <table
                className="w-full text-sm"
                aria-label={`Avancement : ${donnees.modele.libelle}`}
              >
                <thead className="bg-muted/40">
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 bg-inherit px-3 py-2 text-left font-medium"
                    >
                      Client et période
                    </th>
                    {donnees.modele.etapes.map((e) => (
                      <th
                        key={e.id}
                        scope="col"
                        className="min-w-24 px-2 py-2 text-center align-bottom text-xs font-medium"
                      >
                        {e.ordre}. {e.titre}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Avancement
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {donnees.lignes.map((l) => {
                    const etats = donnees.modele.etapes.map(
                      (e) => l.etats.get(e.id) ?? ("absente" as const),
                    );
                    const { faites, total } = compterAvancement(etats);
                    return (
                      <tr key={l.id} className="border-border border-t">
                        <th
                          scope="row"
                          className="sticky left-0 bg-white px-3 py-2 text-left font-normal"
                        >
                          <Link
                            href={`/mandats/${l.mandat.id}?onglet=suivi`}
                            className="font-medium underline"
                          >
                            {l.mandat.client.nom}
                          </Link>
                          <span className="text-muted-foreground block text-xs">
                            {libellePeriode(l.periode)} · {l.mandat.numero}
                            {l.responsable ? ` · ${nomCollaborateur(l.responsable)}` : ""}
                            {l.statut !== "en_cours"
                              ? ` · ${LIBELLES_STATUT_PROCESSUS[l.statut]}`
                              : ""}
                          </span>
                        </th>
                        {donnees.modele.etapes.map((e, i) => {
                          const tache = l.parEtape.get(e.id);
                          const etat = etats[i]!;
                          const libelle = `${e.titre} : ${LIBELLES_ETAT_ETAPE[etat]}${
                            tache?.echeance ? `, échéance ${formaterDate(tache.echeance)}` : ""
                          }${tache?.responsable ? `, ${nomCollaborateur(tache.responsable)}` : ""}`;
                          return (
                            <td key={e.id} className="px-2 py-2 text-center">
                              {tache ? (
                                <Link
                                  href={`/taches/${tache.id}`}
                                  title={libelle}
                                  className="inline-block rounded-full focus-visible:ring-3 focus-visible:outline-none"
                                >
                                  <Pastille etat={etat} />
                                  <span className="sr-only">{libelle}</span>
                                </Link>
                              ) : (
                                <span title={libelle}>
                                  <Pastille etat={etat} />
                                  <span className="sr-only">{libelle}</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right tabular-nums">
                          {faites} / {total}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
