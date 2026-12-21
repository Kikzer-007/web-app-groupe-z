import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { ListeAnomalies } from "@/components/qualite/liste-anomalies";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { exiger } from "@/lib/authz";
import { periodeVoisine } from "@/lib/cockpit/regles";
import { transactionPour } from "@/lib/db";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  joursDepuis,
  LIBELLES_RESULTAT,
  lireFiltresQualite,
  parametresQualite,
} from "@/lib/qualite/regles";
import { chargerTableauQualite, PLAFOND_LISTE } from "@/lib/qualite/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { traiterAnomalieAction } from "../taches/actions";

export const metadata: Metadata = { title: "Qualité" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const LIBELLES_TYPES = { mois: "Mois", trimestre: "Trimestre", annee: "Année" } as const;
const NOM_MOIS = new Intl.DateTimeFormat("fr-CH", { month: "short", timeZone: "UTC" });

/**
 * Qualité (FMS lot 5, étape 5.1 ; plan § 6) : les tâches qui attendent un
 * contrôle, les contrôles faits, les anomalies ouvertes, et les anomalies
 * par cause et par mois. Des causes, jamais un classement des personnes
 * (principe 3). `qualite.consulter` ; la RLS borne aux entités autorisées.
 */
export default async function PageQualite({ searchParams }: Props) {
  const parametres = await searchParams;
  const { utilisateur } = await exiger("qualite.consulter", "/qualite");
  const { message, erreur } = lireRetours(parametres);
  const maintenant = new Date();
  const filtres = lireFiltresQualite(parametres, aujourdhuiUtc(maintenant));
  const t = await transactionPour(utilisateur.contexte, (tx) => chargerTableauQualite(tx, filtres));
  const recherche = new URLSearchParams(parametresQualite(filtres)).toString();
  const chemin = `/qualite?${recherche}`;
  const lien = (p: string) =>
    `/qualite?${new URLSearchParams(parametresQualite(filtres, { p })).toString()}`;
  const avant = periodeVoisine(filtres.periode, -1);
  const apres = periodeVoisine(filtres.periode, 1);
  const peutExporter = utilisateur.permissions.includes("qualite.exporter");
  const tableau = "overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5";

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("gestion")}
    >
      <EnTeteModule
        module="gestion"
        icone={<ShieldCheck />}
        titre="Qualité"
        description="Les contrôles à quatre yeux et les anomalies relevées. Les statistiques portent sur les causes, jamais sur les personnes."
        actions={
          peutExporter ? (
            <div className="flex flex-wrap gap-2">
              <Exporter
                route="/api/qualite/controles/export"
                parametres={parametresQualite(filtres)}
                libelle="Exporter les contrôles"
                description="Les contrôles de la période, avec les filtres. L'export est journalisé."
              />
              <Exporter
                route="/api/qualite/anomalies/export"
                parametres={parametresQualite(filtres)}
                libelle="Exporter les anomalies"
                description="Les anomalies de la période, avec leur cause et leur statut. L'export est journalisé."
              />
            </div>
          ) : null
        }
      />
      <Retours message={message} erreur={erreur} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filtres qualité">
          <div className="space-y-1.5">
            <Label htmlFor="filtre-type">Période</Label>
            <NativeSelect id="filtre-type" name="type" defaultValue={filtres.periode.type}>
              {(["mois", "trimestre", "annee"] as const).map((v) => (
                <NativeSelectOption key={v} value={v}>
                  {LIBELLES_TYPES[v]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-prestation">Prestation</Label>
            <NativeSelect
              id="filtre-prestation"
              name="prestation"
              defaultValue={filtres.prestation ?? ""}
            >
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {t.prestations.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-controleur">Contrôleur</Label>
            <NativeSelect
              id="filtre-controleur"
              name="controleur"
              defaultValue={filtres.controleur ?? ""}
            >
              <NativeSelectOption value="">Tous</NativeSelectOption>
              {t.controleurs.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {nomCollaborateur(c)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit">Afficher</Button>
        </form>
        <nav aria-label="Périodes" className="flex items-center gap-2">
          <Link
            href={lien(avant.code)}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
            aria-label={`Période précédente : ${avant.libelle}`}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h2 className="min-w-44 text-center font-medium">{filtres.periode.libelle}</h2>
          <Link
            href={lien(apres.code)}
            className={buttonVariants({ variant: "outline", size: "sm", className: "bg-white" })}
            aria-label={`Période suivante : ${apres.libelle}`}
          >
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
      </div>

      <section aria-labelledby="titre-attente" className="space-y-2">
        <h2 id="titre-attente" className="text-lg font-medium">
          En attente de contrôle ({t.enAttente.length})
        </h2>
        <p className="text-muted-foreground text-sm">
          Les tâches dont le responsable a demandé le contrôle, les plus anciennes d&apos;abord.
        </p>
        {t.enAttente.length === 0 ? (
          <p className="text-muted-foreground rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
            Aucune tâche n&apos;attend de contrôle.
          </p>
        ) : (
          <div className={tableau}>
            <Table aria-label="Tâches en attente de contrôle">
              <TableHeader>
                <TableRow className="bg-muted/60">
                  <TableHead className="pl-5">Tâche</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Responsable</TableHead>
                  <TableHead>Demandé</TableHead>
                  <TableHead>Échéance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.enAttente.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="pl-5">
                      <Link href={`/taches/${a.id}`} className="font-medium hover:underline">
                        {a.titre}
                      </Link>
                      {a.mandat ? (
                        <span className="text-muted-foreground block font-mono text-xs">
                          {a.mandat.numero}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>{a.client?.nom ?? "—"}</TableCell>
                    <TableCell>{nomCollaborateur(a.responsable)}</TableCell>
                    <TableCell>
                      {a.controleDemandeLe
                        ? `il y a ${joursDepuis(a.controleDemandeLe, maintenant)} j`
                        : "—"}
                    </TableCell>
                    <TableCell>{a.echeance ? formaterDate(a.echeance) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section aria-labelledby="titre-cause" className="space-y-2">
        <h2 id="titre-cause" className="text-lg font-medium">
          Anomalies par cause
        </h2>
        {t.parCause.length === 0 ? (
          <p className="text-muted-foreground rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
            Aucune anomalie sur la période.
          </p>
        ) : (
          <div className={tableau}>
            <Table aria-label="Anomalies par cause et par mois">
              <TableHeader>
                <TableRow className="bg-muted/60">
                  <TableHead className="pl-5">Cause</TableHead>
                  {t.mois.map((m) => (
                    <TableHead key={m} className="text-right">
                      <abbr title={m} className="no-underline">
                        {NOM_MOIS.format(new Date(`${m}-01T00:00:00Z`))}
                      </abbr>
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Majeures</TableHead>
                  <TableHead className="text-right">Ouvertes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.parCause.map((l) => (
                  <TableRow key={l.cause}>
                    <TableHead scope="row" className="pl-5 font-medium">
                      {l.cause}
                    </TableHead>
                    {t.mois.map((m) => (
                      <TableCell key={m} className="text-right tabular-nums">
                        {l.parMois[m] || ""}
                      </TableCell>
                    ))}
                    <TableCell className="text-right font-medium tabular-nums">{l.total}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.majeures}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.ouvertes}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section aria-labelledby="titre-ouvertes" className="space-y-2">
        <h2 id="titre-ouvertes" className="text-lg font-medium">
          Anomalies ouvertes ({t.ouvertes.length})
        </h2>
        <p className="text-muted-foreground text-sm">
          Toutes périodes. Une anomalie se corrige en terminant sa tâche de correction, ou à la main
          ; « acceptée » la garde telle quelle.
        </p>
        {t.ouvertes.length === 0 ? (
          <p className="text-muted-foreground rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
            Aucune anomalie ouverte.
          </p>
        ) : (
          <ul className="space-y-3">
            {t.ouvertes.map((a) => (
              <li key={a.id} className="rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
                <p className="text-muted-foreground">
                  Relevée le {formaterDate(a.createdAt)}
                  {a.controle.tache ? (
                    <>
                      {" sur "}
                      <Link href={`/taches/${a.controle.tache.id}`} className="underline">
                        {a.controle.tache.titre}
                      </Link>
                    </>
                  ) : null}
                  {a.controle.mandat ? ` · ${a.controle.mandat.numero}` : null}
                  {a.controle.prestation ? ` · ${a.controle.prestation.libelle}` : null}
                  {a.controle.tacheCorrection ? (
                    <>
                      {" · "}
                      <Link href={`/taches/${a.controle.tacheCorrection.id}`} className="underline">
                        tâche de correction
                      </Link>
                    </>
                  ) : null}
                </p>
                <ListeAnomalies
                  anomalies={[a]}
                  peutTraiter
                  chemin={chemin}
                  action={traiterAnomalieAction}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titre-faits" className="space-y-2">
        <h2 id="titre-faits" className="text-lg font-medium">
          Contrôles faits ({t.controles.length}
          {t.controles.length === PLAFOND_LISTE ? "+" : ""})
        </h2>
        {t.controles.length === 0 ? (
          <p className="text-muted-foreground rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
            Aucun contrôle sur la période.
          </p>
        ) : (
          <div className={tableau}>
            <Table aria-label="Contrôles faits">
              <TableHeader>
                <TableRow className="bg-muted/60">
                  <TableHead className="pl-5">Date</TableHead>
                  <TableHead>Tâche</TableHead>
                  <TableHead>Prestation</TableHead>
                  <TableHead>Contrôleur</TableHead>
                  <TableHead>Résultat</TableHead>
                  <TableHead className="text-right">Anomalies</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.controles.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="pl-5">{formaterDate(c.createdAt)}</TableCell>
                    <TableCell>
                      {c.tache ? (
                        <Link href={`/taches/${c.tache.id}`} className="hover:underline">
                          {c.tache.titre}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">
                          {c.clientEfface ? "Client effacé" : "Tâche supprimée"}
                        </span>
                      )}
                      {c.mandat ? (
                        <span className="text-muted-foreground block text-xs">
                          <span className="font-mono">{c.mandat.numero}</span> ·{" "}
                          {c.mandat.client.nom}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>{c.prestation?.libelle ?? "—"}</TableCell>
                    <TableCell>{nomCollaborateur(c.controleur)}</TableCell>
                    <TableCell>
                      <Badge variant={c.resultat === "valide" ? "default" : "destructive"}>
                        {LIBELLES_RESULTAT[c.resultat]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c._count.anomalies}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </section>
  );
}
