import Link from "next/link";
import { Ban, Check, Ellipsis, RotateCcw, ShieldCheck } from "lucide-react";
import type { TacheStatut } from "@/generated/prisma/enums";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Confirmation } from "@/components/ui/confirmation";
import { estClose, libelleTransition, transitionsDepuis } from "@/lib/taches/regles";

type Action = (formData: FormData) => Promise<void>;
type TacheAgie = { id: string; titre: string; statut: TacheStatut };

/** Champs cachés d'un changement de statut (le titre sert au message de retour). */
export function ChampsStatut({
  tache,
  retour,
  vers,
}: {
  tache: TacheAgie;
  retour: string;
  vers?: TacheStatut;
}) {
  return (
    <>
      <input type="hidden" name="retour" value={retour} />
      <input type="hidden" name="tacheId" value={tache.id} />
      <input type="hidden" name="titreTache" value={tache.titre} />
      {vers ? <input type="hidden" name="statut" value={vers} /> : null}
    </>
  );
}

/**
 * « Annuler la tâche… » : demande confirmation avant d'annuler (une tâche
 * annulée sort des listes de travail ; on peut la réouvrir).
 */
export function AnnulerTache({
  tache,
  retour,
  action,
  taille = "sm",
  className,
}: {
  tache: TacheAgie;
  retour: string;
  action: Action;
  taille?: "sm" | "default";
  className?: string;
}) {
  return (
    <Confirmation
      declencheur={{
        libelle: "Annuler la tâche…",
        icone: <Ban aria-hidden="true" />,
        variante: "ghost",
        taille,
        className,
      }}
      titre={`Annuler « ${tache.titre} » ?`}
      message="La tâche quitte les listes de travail et ne compte plus dans le retard. Vous pourrez la réouvrir depuis « Terminées ou annulées »."
      action={action}
      cache={<ChampsStatut tache={tache} retour={retour} vers="annulee" />}
      libelleConfirmer="Annuler la tâche"
      libelleEnCours="Annulation…"
    />
  );
}

/** Mène à l'encart Contrôle : remplace « Terminer » tant que le contrôle n'est pas validé. */
export function LienControle({ tache }: { tache: Pick<TacheAgie, "id" | "titre"> }) {
  return (
    <Link
      href={`/taches/${tache.id}#controle`}
      className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
      title="À contrôler avant de pouvoir terminer"
    >
      <ShieldCheck aria-hidden="true" />
      Voir le contrôle
      <span className="sr-only"> de la tâche {tache.titre}</span>
    </Link>
  );
}

/**
 * Actions d'une ligne de tâche (refonte UX) : une seule action visible,
 * « Terminer » (« Voir le contrôle » si un contrôle est attendu, « Réouvrir »
 * pour une tâche close), à droite ; les autres
 * changements de statut dans le menu « ⋯ » (sans JavaScript, sauf
 * l'annulation, confirmée dans une fenêtre). Chaque bouton est un formulaire.
 */
export function ActionsTache({
  tache,
  retour,
  action,
}: {
  tache: TacheAgie & { controleAttendu: boolean };
  retour: string;
  action: Action;
}) {
  const cibles = transitionsDepuis(tache.statut);
  if (cibles.length === 0) return null;
  const principale: TacheStatut | undefined = cibles.includes("terminee")
    ? "terminee"
    : estClose(tache.statut)
      ? "a_faire"
      : undefined;
  const autres = cibles.filter((v) => v !== principale && v !== "annulee");
  const annulable = cibles.includes("annulee");

  return (
    <div className="flex shrink-0 items-center gap-1 self-center">
      {principale === "terminee" && tache.controleAttendu ? (
        <LienControle tache={tache} />
      ) : principale ? (
        <form action={action}>
          <ChampsStatut tache={tache} retour={retour} vers={principale} />
          <BoutonEnvoi
            size="sm"
            variant="outline"
            libelleEnCours={`${libelleTransition(tache.statut, principale)}…`}
          >
            {principale === "terminee" ? (
              <Check aria-hidden="true" />
            ) : (
              <RotateCcw aria-hidden="true" />
            )}
            {libelleTransition(tache.statut, principale)}
            <span className="sr-only"> la tâche {tache.titre}</span>
          </BoutonEnvoi>
        </form>
      ) : null}
      {autres.length > 0 || annulable ? (
        <details className="relative">
          <summary
            className="hover:bg-muted grid size-8 cursor-pointer list-none place-items-center rounded-lg select-none [&::-webkit-details-marker]:hidden"
            title="Autres actions"
          >
            <Ellipsis aria-hidden="true" className="size-4" />
            <span className="sr-only">Autres actions pour la tâche {tache.titre}</span>
          </summary>
          <div className="absolute right-0 z-20 mt-1 flex w-56 flex-col gap-0.5 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-black/10">
            {autres.map((vers) => (
              <form key={vers} action={action}>
                <ChampsStatut tache={tache} retour={retour} vers={vers} />
                <BoutonEnvoi size="sm" variant="ghost" className="w-full justify-start">
                  {libelleTransition(tache.statut, vers)}
                  <span className="sr-only"> la tâche {tache.titre}</span>
                </BoutonEnvoi>
              </form>
            ))}
            {annulable ? (
              <AnnulerTache
                tache={tache}
                retour={retour}
                action={action}
                className="w-full justify-start"
              />
            ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}
