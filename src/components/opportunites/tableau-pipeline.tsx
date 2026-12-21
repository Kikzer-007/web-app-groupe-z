"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore, useTransition, type DragEvent } from "react";
import { PencilLine, Share2, Workflow } from "lucide-react";
import type { OpportuniteStatut } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterMontant } from "@/lib/format";
import {
  LIBELLES_ORIGINE,
  LIBELLES_STATUT_OPPORTUNITE,
  transitionsCarte,
  type CarteOpportunite,
} from "@/lib/opportunites/regles";
import type { Pipeline } from "@/lib/opportunites/service";

const ICONES_ORIGINE = { regle: Workflow, recommandation: Share2, manuelle: PencilLine } as const;

/** Intensité de la pastille de chaque colonne : plus on avance, plus elle est pleine. */
const OPACITE_COLONNE: Partial<Record<OpportuniteStatut, number>> = {
  detectee: 0.35,
  proposee: 0.6,
  offre_en_cours: 0.8,
  signee: 1,
};

const total = (cartes: readonly CarteOpportunite[]) =>
  cartes.reduce((somme, c) => somme + (c.montantEstime ?? 0), 0);

type Action = (formData: FormData) => Promise<void>;

/**
 * Tableau du pipeline : colonnes par statut, cartes déplaçables par
 * glisser-déposer (souris) et par le menu « Déplacer vers » de chaque carte
 * (clavier, lecteur d'écran, sans JavaScript). Les deux chemins appellent la
 * même Server Action ; « Perdue » demande un motif, donc passe par le menu.
 */
export function TableauPipeline({
  pipeline,
  retour,
  action,
}: {
  pipeline: Pipeline;
  retour: string;
  action: Action;
}) {
  const [enCours, demarrer] = useTransition();
  const [glissee, setGlissee] = useState<CarteOpportunite | null>(null);
  const [survolee, setSurvolee] = useState<OpportuniteStatut | null>(null);
  // Vrai une fois le composant hydraté : le glisser-déposer est alors actif (le
  // menu « Déplacer vers » fonctionne avant, sans JavaScript).
  const glisserActif = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const deposer = (statut: OpportuniteStatut) => (e: DragEvent) => {
    e.preventDefault();
    setSurvolee(null);
    const carte = glissee;
    setGlissee(null);
    if (!carte || !transitionsCarte(carte).includes(statut)) {
      return;
    }
    const id = carte.id;
    const fd = new FormData();
    fd.set("retour", retour);
    fd.set("opportuniteId", id);
    fd.set("statut", statut);
    if (statut === "signee") {
      fd.set("ajouterService", "1");
    }
    demarrer(() => action(fd));
  };

  return (
    <div
      className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
      aria-busy={enCours}
      data-testid="pipeline"
      data-glisser={glisserActif ? "actif" : "inactif"}
    >
      {pipeline.colonnes.map((colonne) => {
        const acceptable = glissee ? transitionsCarte(glissee).includes(colonne.statut) : false;
        return (
          <section
            key={colonne.statut}
            aria-labelledby={`colonne-${colonne.statut}`}
            data-statut={colonne.statut}
            onDragOver={(e) => {
              if (acceptable) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setSurvolee(colonne.statut);
              }
            }}
            onDragLeave={() => setSurvolee((s) => (s === colonne.statut ? null : s))}
            onDrop={deposer(colonne.statut)}
            className={[
              "flex min-h-48 flex-col gap-3 rounded-2xl bg-white/60 p-3 ring-1 transition-colors",
              acceptable ? "ring-dashed ring-(--module-pipeline)" : "ring-transparent",
              survolee === colonne.statut ? "bg-(--module-pipeline-teinte)" : "",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <h2
                id={`colonne-${colonne.statut}`}
                className="flex items-center gap-2 text-sm font-semibold"
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full bg-(--module-pipeline)"
                  style={{ opacity: OPACITE_COLONNE[colonne.statut] ?? 1 }}
                />
                {colonne.libelle}
                <span className="bg-background text-muted-foreground rounded-full px-2 text-xs font-medium">
                  {colonne.cartes.length}
                </span>
              </h2>
              {total(colonne.cartes) > 0 ? (
                <span className="text-muted-foreground text-xs">
                  {formaterMontant(total(colonne.cartes), { devise: true })}
                </span>
              ) : null}
            </div>
            <ul className="flex flex-col gap-2" aria-label={`Opportunités ${colonne.libelle}`}>
              {colonne.cartes.map((carte) => (
                <li key={carte.id}>
                  <Carte
                    carte={carte}
                    retour={retour}
                    action={action}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/opportunite", carte.id);
                      e.dataTransfer.setData("text/statut", carte.statut);
                      e.dataTransfer.effectAllowed = "move";
                      setGlissee(carte);
                    }}
                    onDragEnd={() => {
                      setGlissee(null);
                      setSurvolee(null);
                    }}
                  />
                </li>
              ))}
            </ul>
            {colonne.cartes.length === 0 ? (
              <p className="text-muted-foreground rounded-xl border border-dashed px-3 py-6 text-center text-xs">
                Aucune opportunité.
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function Carte({
  carte,
  retour,
  action,
  onDragStart,
  onDragEnd,
}: {
  carte: CarteOpportunite;
  retour: string;
  action: Action;
  onDragStart: (e: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  const IconeOrigine = ICONES_ORIGINE[carte.origine];
  const entite = ENTITES_UI[carte.entite];
  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      aria-label={`${carte.titulaire.nom} : ${carte.titre}`}
      className="bg-background space-y-2 rounded-xl p-3.5 text-sm shadow-[0_1px_3px_rgba(0,0,0,0.08)] ring-1 ring-black/5 transition-shadow hover:shadow-md"
    >
      <p className="flex items-start justify-between gap-2">
        <span>
          <Link href={carte.titulaire.href} className="font-medium hover:underline">
            {carte.titulaire.nom}
          </Link>
          {carte.titulaire.prospectId ? (
            <Badge variant="outline" className="ml-1.5">
              Prospect
            </Badge>
          ) : null}
        </span>
        <span
          className="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-xs"
          title={`Origine : ${LIBELLES_ORIGINE[carte.origine]}`}
        >
          <IconeOrigine aria-hidden="true" className="size-3.5" />
          <span className="sr-only">Origine : </span>
          {LIBELLES_ORIGINE[carte.origine]}
        </span>
      </p>
      <p>{carte.titre}</p>
      <p className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{carte.serviceLibelle}</Badge>
        {carte.montantEstime !== null ? (
          <Badge variant="secondary">
            {formaterMontant(carte.montantEstime, { devise: true })}
          </Badge>
        ) : null}
      </p>
      <p className="text-muted-foreground text-xs">
        {entite.libelle} · {carte.responsable} · depuis {carte.ageJours} j
        {carte.regle ? ` · règle « ${carte.regle} »` : ""}
        {carte.recommandePar ? ` · recommandée par ${carte.recommandePar}` : ""}
      </p>
      <MenuDeplacer carte={carte} retour={retour} action={action} />
    </article>
  );
}

/** Menu « Déplacer vers » : un formulaire par transition autorisée (sans JavaScript). */
export function MenuDeplacer({
  carte,
  retour,
  action,
}: {
  carte: CarteOpportunite;
  retour: string;
  action: Action;
}) {
  const id = useId();
  const cibles = transitionsCarte(carte);
  // Un prospect se signe en ouvrant le client (formulaire d'ouverture prérempli).
  const ouvrir =
    carte.titulaire.prospectId && carte.statut === "offre_en_cours"
      ? `/clients/nouveau?prospect=${carte.titulaire.prospectId}`
      : null;
  if (cibles.length === 0 && !ouvrir) {
    return null;
  }
  return (
    <details className="group text-xs">
      <summary className="hover:bg-muted inline-flex cursor-pointer items-center rounded-full border px-3 py-1 font-medium select-none">
        Déplacer vers
        <span className="sr-only"> : {carte.titre}</span>
      </summary>
      <div className="mt-2 space-y-2">
        {cibles.map((statut) => (
          <form key={statut} action={action} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="retour" value={retour} />
            <input type="hidden" name="opportuniteId" value={carte.id} />
            <input type="hidden" name="statut" value={statut} />
            {statut === "perdue" ? (
              <div className="min-w-40 flex-1 space-y-1">
                <Label htmlFor={`${id}-motif`}>Motif de la perte</Label>
                <Input
                  id={`${id}-motif`}
                  name="motifPerte"
                  required
                  minLength={3}
                  maxLength={500}
                />
              </div>
            ) : null}
            {statut === "signee" ? (
              <label className="flex items-center gap-2">
                <input type="checkbox" name="ajouterService" value="1" defaultChecked />
                Ajouter le service à la fiche
              </label>
            ) : null}
            <Button type="submit" size="sm" variant={statut === "perdue" ? "outline" : "default"}>
              {LIBELLES_STATUT_OPPORTUNITE[statut]}
            </Button>
          </form>
        ))}
        {ouvrir ? (
          <p>
            <Link href={ouvrir} className="font-medium underline">
              Signée : ouvrir le client
            </Link>
          </p>
        ) : null}
      </div>
    </details>
  );
}
