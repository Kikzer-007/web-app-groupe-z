"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useTransition, type DragEvent } from "react";
import { CalendarClock, Timer } from "lucide-react";
import type { TacheStatut } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { AnnulerTache, ChampsStatut } from "./actions-tache";
import { MenuDetails } from "./menu-details";
import {
  formaterDuree,
  LIBELLES_STATUT_TACHE,
  libelleTransition,
  transitionTacheAutorisee,
  transitionsDepuis,
} from "@/lib/taches/regles";

/** Carte d'une tâche, sérialisable (préparée par la page). */
export type CarteTache = {
  id: string;
  titre: string;
  statut: TacheStatut;
  priorite: "basse" | "normale" | "haute";
  /** « 18.12.2026 » ou null. */
  echeance: string | null;
  echue: boolean;
  client: string | null;
  responsable: string;
  dureePrevueMinutes: number | null;
};

export type ColonneTaches = { statut: TacheStatut; cartes: CarteTache[] };

type Action = (formData: FormData) => Promise<void>;

/**
 * Tableau des tâches : une colonne par statut. Une carte se déplace par
 * glisser-déposer (souris) ou par son menu « Déplacer vers » (clavier,
 * lecteur d'écran, sans JavaScript) ; les deux appellent la même Server
 * Action. « En attente » ne se pose pas à la main : la colonne n'accepte rien.
 */
export function TableauTaches({
  colonnes,
  retour,
  action,
}: {
  colonnes: readonly ColonneTaches[];
  retour: string;
  action: Action;
}) {
  const [enCours, demarrer] = useTransition();
  const [glissee, setGlissee] = useState<{ id: string; statut: TacheStatut; titre: string } | null>(
    null,
  );
  const [survolee, setSurvolee] = useState<TacheStatut | null>(null);
  const glisserActif = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const deposer = (statut: TacheStatut) => (e: DragEvent) => {
    e.preventDefault();
    setSurvolee(null);
    const id = e.dataTransfer.getData("text/tache") || glissee?.id;
    const depuis = (e.dataTransfer.getData("text/statut") || glissee?.statut) as
      TacheStatut | undefined;
    setGlissee(null);
    if (!id || !depuis || !transitionTacheAutorisee(depuis, statut)) {
      return;
    }
    const fd = new FormData();
    fd.set("retour", retour);
    fd.set("tacheId", id);
    fd.set("statut", statut);
    const titre = e.dataTransfer.getData("text/titre") || glissee?.titre;
    if (titre) fd.set("titreTache", titre);
    demarrer(() => action(fd));
  };

  return (
    <div
      className="grid gap-4 md:grid-cols-2 xl:grid-cols-5"
      aria-busy={enCours}
      data-testid="tableau-taches"
      data-glisser={glisserActif ? "actif" : "inactif"}
    >
      {colonnes.map((colonne) => {
        const acceptable = glissee
          ? transitionTacheAutorisee(glissee.statut, colonne.statut)
          : false;
        const libelle = LIBELLES_STATUT_TACHE[colonne.statut];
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
              "flex min-h-48 min-w-0 flex-col gap-3 rounded-2xl bg-white/60 p-3 ring-1 transition-colors",
              acceptable ? "ring-dashed ring-(--module-taches)" : "ring-transparent",
              survolee === colonne.statut ? "bg-(--module-taches-teinte)" : "",
            ].join(" ")}
          >
            <h2
              id={`colonne-${colonne.statut}`}
              className="flex items-center gap-2 px-1 text-sm font-semibold"
            >
              <span aria-hidden="true" className="size-2.5 rounded-full bg-(--module-taches)" />
              {libelle}
              <span className="bg-background text-muted-foreground rounded-full px-2 text-xs font-medium">
                {colonne.cartes.length}
              </span>
            </h2>
            {colonne.statut === "terminee" ? (
              <p className="text-muted-foreground px-1 text-xs">Les 14 derniers jours.</p>
            ) : null}
            <ul className="flex flex-col gap-2" aria-label={`Tâches ${libelle}`}>
              {colonne.cartes.map((carte) => (
                <li key={carte.id}>
                  <Carte
                    carte={carte}
                    retour={retour}
                    action={action}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/tache", carte.id);
                      e.dataTransfer.setData("text/statut", carte.statut);
                      e.dataTransfer.setData("text/titre", carte.titre);
                      e.dataTransfer.effectAllowed = "move";
                      setGlissee({ id: carte.id, statut: carte.statut, titre: carte.titre });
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
                Aucune tâche.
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
  carte: CarteTache;
  retour: string;
  action: Action;
  onDragStart: (e: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  return (
    <article
      draggable={transitionsDepuis(carte.statut).length > 0}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      aria-label={carte.titre}
      className="bg-background space-y-2 rounded-xl p-3.5 text-sm shadow-[0_1px_3px_rgba(0,0,0,0.08)] ring-1 ring-black/5 transition-shadow hover:shadow-md"
    >
      <p className="flex items-start justify-between gap-2">
        <Link
          href={`/taches/${carte.id}`}
          className="min-w-0 font-medium [overflow-wrap:anywhere] hover:underline"
        >
          {carte.titre}
        </Link>
        {carte.priorite === "haute" ? (
          <Badge variant="destructive" className="shrink-0">
            Haute
          </Badge>
        ) : null}
      </p>
      {carte.client ? (
        <p className="text-muted-foreground truncate text-xs" title={carte.client}>
          {carte.client}
        </p>
      ) : null}
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span
          className={[
            "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5",
            carte.echue ? "bg-danger/10 text-danger font-medium" : "bg-muted",
          ].join(" ")}
        >
          <CalendarClock aria-hidden="true" className="size-3" />
          {carte.echue ? "Échue · " : ""}
          {carte.echeance ?? "Sans échéance"}
        </span>
        {carte.dureePrevueMinutes ? (
          <span className="inline-flex items-center gap-1">
            <Timer aria-hidden="true" className="size-3" />
            <span className="sr-only">durée prévue </span>
            {formaterDuree(carte.dureePrevueMinutes)}
          </span>
        ) : null}
        <span className="min-w-0 truncate" title={carte.responsable}>
          {carte.responsable}
        </span>
      </p>
      <MenuDeplacer carte={carte} retour={retour} action={action} />
    </article>
  );
}

/** Menu « Déplacer vers » : un formulaire par transition autorisée (sans JavaScript). */
function MenuDeplacer({
  carte,
  retour,
  action,
}: {
  carte: CarteTache;
  retour: string;
  action: Action;
}) {
  const cibles = transitionsDepuis(carte.statut);
  if (cibles.length === 0) {
    return null;
  }
  return (
    <MenuDetails
      className="text-xs"
      classeResume="hover:bg-muted focus-visible:ring-ring/50 inline-flex cursor-pointer items-center rounded-full border px-3 py-1 font-medium outline-none select-none focus-visible:ring-3"
      resume={
        <>
          Déplacer vers
          <span className="sr-only"> : {carte.titre}</span>
        </>
      }
    >
      <div className="mt-2 flex flex-wrap gap-1.5">
        {cibles
          .filter((statut) => statut !== "annulee")
          .map((statut) => (
            <form key={statut} action={action}>
              <ChampsStatut tache={carte} retour={retour} vers={statut} />
              <BoutonEnvoi size="sm" variant="outline">
                {libelleTransition(carte.statut, statut)}
                <span className="sr-only"> la tâche {carte.titre}</span>
              </BoutonEnvoi>
            </form>
          ))}
        {cibles.includes("annulee") ? (
          <AnnulerTache tache={carte} retour={retour} action={action} />
        ) : null}
      </div>
    </MenuDetails>
  );
}
