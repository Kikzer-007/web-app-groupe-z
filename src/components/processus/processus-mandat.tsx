import Link from "next/link";
import { Ban, Plus } from "lucide-react";
import { annulerProcessusAction, lancerProcessusAction } from "@/app/(app)/mandats/[id]/actions";
import { Badge } from "@/components/ui/badge";
import { FenetreLibre } from "@/components/mandats/fenetre-libre";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Button } from "@/components/ui/button";
import { Confirmation } from "@/components/ui/confirmation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { RecurrenceProcessus } from "@/generated/prisma/enums";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  LIBELLES_RECURRENCE,
  LIBELLES_STATUT_PROCESSUS,
  libellePeriode,
  periodesProposees,
  type TachePrevue,
  type EtapeIgnoree,
} from "@/lib/processus/regles";
import type { chargerProcessusMandat } from "@/lib/processus/service";
import { formaterDuree } from "@/lib/taches/regles";

/**
 * Processus d'un mandat (FMS lot 2, étape 2.3, écran 4) : processus lancés
 * avec leur avancement ; lancement en trois temps (modèle, période, aperçu
 * puis confirmation). Les choix passent par l'URL (formulaires GET).
 */

type ProcessusLance = Awaited<ReturnType<typeof chargerProcessusMandat>>[number];
type ModeleLancable = { id: string; libelle: string; recurrence: RecurrenceProcessus };

export type Apercu =
  | { ok: false; erreur: string }
  | {
      ok: true;
      modeleId: string;
      periode: string;
      taches: readonly TachePrevue[];
      ignorees: readonly EtapeIgnoree[];
    };

/** La période courante (pour un modèle ponctuel, aujourd'hui). */
function periodeParDefaut(modele: ModeleLancable, aujourdhui: Date): string {
  const periodes = periodesProposees(modele.recurrence, aujourdhui);
  return periodes[1] ?? periodes[0]!;
}

export function ProcessusMandat({
  mandatId,
  processus,
  modeles,
  peutLancer,
  choix,
  apercu,
  personnes,
  aujourdhui,
}: {
  mandatId: string;
  processus: readonly ProcessusLance[];
  modeles: readonly ModeleLancable[];
  peutLancer: boolean;
  /** Modèle choisi (étape 2 du lancement). */
  choix: ModeleLancable | null;
  apercu: Apercu | null;
  /** Noms des responsables possibles, par identifiant. */
  personnes: ReadonlyMap<string, { prenom: string; nom: string }>;
  aujourdhui: Date;
}) {
  const ici = `/mandats/${mandatId}?onglet=suivi`;
  return (
    <Card id="processus">
      <CardHeader>
        <CardTitle>Processus</CardTitle>
        <CardDescription>
          Un processus crée les tâches d&apos;un modèle (bouclement, TVA, salaires…) pour une
          période, confiées à l&apos;équipe du mandat et enchaînées par leurs dépendances.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {processus.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucun processus lancé sur ce mandat.
            {peutLancer
              ? " « Lancer un processus » crée les tâches d'un modèle pour une période."
              : null}
          </p>
        ) : (
          <Table aria-label="Processus du mandat" className="[&_td]:whitespace-normal">
            <TableHeader>
              <TableRow>
                <TableHead>Processus</TableHead>
                <TableHead>Période</TableHead>
                <TableHead>Avancement</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {processus.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="[overflow-wrap:anywhere]">
                    <Link
                      href={`/taches?vue=liste&portee=toutes&processus=${p.id}`}
                      className="underline"
                    >
                      {p.modele.libelle}
                    </Link>
                    <span className="text-muted-foreground block text-xs">
                      Lancé le {formaterDate(p.lanceLe)}
                      {p.automatique
                        ? " automatiquement"
                        : p.lancePar
                          ? ` par ${nomCollaborateur(p.lancePar)}`
                          : ""}
                    </span>
                  </TableCell>
                  <TableCell>{libellePeriode(p.periode)}</TableCell>
                  <TableCell>
                    <span className="tabular-nums">
                      {p.terminees} / {p.total}
                    </span>
                    <span
                      className="bg-muted mt-1 block h-1.5 w-24 overflow-hidden rounded-full"
                      aria-hidden="true"
                    >
                      <span
                        className="bg-primary block h-full"
                        style={{ width: `${p.total ? (100 * p.terminees) / p.total : 0}%` }}
                      />
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.statut === "en_cours" ? "default" : "outline"}>
                      {LIBELLES_STATUT_PROCESSUS[p.statut]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {peutLancer && p.statut === "en_cours" ? (
                      <Confirmation
                        declencheur={{
                          libelle: `Annuler le processus ${p.modele.libelle}`,
                          icone: <Ban aria-hidden="true" />,
                          variante: "ghost",
                          iconeSeule: true,
                        }}
                        titre={`Annuler « ${p.modele.libelle} » ?`}
                        message={`Les tâches encore ouvertes de ce processus (${libellePeriode(p.periode)}) seront annulées ; les tâches terminées restent.`}
                        action={annulerProcessusAction}
                        cache={
                          <>
                            <input type="hidden" name="mandatId" value={mandatId} />
                            <input type="hidden" name="processusId" value={p.id} />
                          </>
                        }
                        libelleConfirmer="Annuler le processus"
                        libelleEnCours="Annulation…"
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {peutLancer ? (
          <FenetreLibre
            key={`${choix?.id ?? "aucun"}-${apercu?.ok ? apercu.periode : ""}`}
            declencheur={{ libelle: "Lancer un processus", icone: <Plus aria-hidden="true" /> }}
            titre="Lancer un processus"
            description="Choisissez le modèle et la période, vérifiez les tâches prévues, puis lancez."
            ouvrirAuChargement={Boolean(choix || apercu)}
            large
          >
            {modeles.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Aucun modèle actif pour cette entité. La direction les tient dans Modèles de
                processus.
              </p>
            ) : (
              <form
                method="get"
                action={`/mandats/${mandatId}`}
                className="flex flex-wrap items-end gap-3"
              >
                <input type="hidden" name="onglet" value="suivi" />
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="lancer-modele">Modèle</Label>
                  <NativeSelect
                    id="lancer-modele"
                    name="lancer"
                    defaultValue={choix?.id ?? ""}
                    className="max-w-full min-w-64"
                    required
                  >
                    <NativeSelectOption value="" disabled>
                      Choisir…
                    </NativeSelectOption>
                    {modeles.map((m) => (
                      <NativeSelectOption key={m.id} value={m.id}>
                        {m.libelle} ({LIBELLES_RECURRENCE[m.recurrence].toLowerCase()})
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                {choix ? (
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="lancer-periode">Période</Label>
                    <NativeSelect
                      id="lancer-periode"
                      name="periode"
                      defaultValue={
                        apercu?.ok ? apercu.periode : periodeParDefaut(choix, aujourdhui)
                      }
                      className="min-w-48"
                    >
                      {periodesProposees(choix.recurrence, aujourdhui).map((p) => (
                        <NativeSelectOption key={p} value={p}>
                          {libellePeriode(p)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                ) : null}
                <Button type="submit" variant={choix ? "outline" : "default"}>
                  {choix ? "Voir les tâches prévues" : "Choisir la période"}
                </Button>
              </form>
            )}

            {apercu && !apercu.ok ? (
              <p role="alert" className="text-danger text-sm">
                {apercu.erreur}
              </p>
            ) : null}
            {apercu?.ok && choix ? (
              <div className="space-y-3">
                <p className="text-sm">
                  <strong>{choix.libelle}</strong>, {libellePeriode(apercu.periode)} :{" "}
                  {apercu.taches.length} tâche{apercu.taches.length > 1 ? "s" : ""} à créer.
                </p>
                <Table aria-label="Tâches prévues" className="[&_td]:whitespace-normal">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tâche</TableHead>
                      <TableHead>Responsable</TableHead>
                      <TableHead>Échéance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {apercu.taches.map((t) => (
                      <TableRow key={t.etapeId}>
                        <TableCell className="[overflow-wrap:anywhere]">
                          {t.ordre}. {t.titre}
                          {t.dureePrevueMinutes ? (
                            <span className="text-muted-foreground block text-xs">
                              {formaterDuree(t.dureePrevueMinutes)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {nomCollaborateur(personnes.get(t.responsableId))}
                          {t.responsableDeRepli ? (
                            <span className="text-muted-foreground block text-xs">
                              Rôle absent de l&apos;équipe : confiée au responsable
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {t.echeance
                            ? formaterDate(t.echeance)
                            : `${t.delaiJours} j. ouvr. après ${t.dependDe.length > 1 ? "les étapes précédentes" : "l'étape précédente"}`}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {apercu.ignorees.length > 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Étapes non créées (prestation pas réalisée par nous) :{" "}
                    {apercu.ignorees.map((e) => e.titre).join(", ")}.
                  </p>
                ) : null}
                <form action={lancerProcessusAction} className="flex flex-wrap justify-end gap-3">
                  <input type="hidden" name="mandatId" value={mandatId} />
                  <input type="hidden" name="modeleId" value={apercu.modeleId} />
                  <input type="hidden" name="periode" value={apercu.periode} />
                  <BoutonEnvoi libelleEnCours="Lancement…">Lancer le processus</BoutonEnvoi>
                  <Button asChild variant="ghost">
                    <Link href={`${ici}#processus`}>Abandonner</Link>
                  </Button>
                </form>
              </div>
            ) : null}
          </FenetreLibre>
        ) : null}
      </CardContent>
    </Card>
  );
}
