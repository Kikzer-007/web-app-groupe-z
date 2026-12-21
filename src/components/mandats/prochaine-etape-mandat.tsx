import { CirclePlay, ClipboardPen } from "lucide-react";
import { LienModifierMandat } from "@/components/mandats/lien-modifier-mandat";
import { ChangerStatut } from "@/components/mandats/statut-mandat";
import { buttonVariants } from "@/components/ui/button";
import { LIBELLES_A_COMPLETER, type InfoACompleter } from "@/lib/mandats/portefeuille";
import type { FicheMandat } from "@/lib/mandats/service";

/**
 * « Prochaine étape » du mandat (refonte UX, MAN-17) : en préparation, l'activer ;
 * des informations manquent, les compléter (ouvre la fenêtre de modification).
 * Sinon rien. Seulement pour qui peut agir.
 */
export function ProchaineEtapeMandat({
  mandat,
  peutActiver,
  peutModifier,
  manque,
}: {
  mandat: FicheMandat;
  peutActiver: boolean;
  peutModifier: boolean;
  manque: readonly InfoACompleter[];
}) {
  if (mandat.statut === "en_preparation" && peutActiver) {
    return (
      <Bandeau
        icone={<CirclePlay className="size-5" aria-hidden="true" />}
        titre="Prochaine étape : activer le mandat"
        texte="Le mandat est en préparation. Activez-le quand il démarre : il faut un responsable et une date de début."
      >
        <ChangerStatut
          mandat={mandat}
          statut="actif"
          declencheur={{ libelle: "Activer le mandat", variante: "default" }}
        />
      </Bandeau>
    );
  }
  if (manque.length > 0 && peutModifier) {
    return (
      <Bandeau
        icone={<ClipboardPen className="size-5" aria-hidden="true" />}
        titre="Prochaine étape : compléter les informations"
        texte={`À renseigner : ${manque.map((m) => LIBELLES_A_COMPLETER[m]).join(", ")}.`}
      >
        <LienModifierMandat mandatId={mandat.id} className={buttonVariants()}>
          Compléter les informations
        </LienModifierMandat>
      </Bandeau>
    );
  }
  return null;
}

function Bandeau({
  icone,
  titre,
  texte,
  children,
}: {
  icone: React.ReactNode;
  titre: string;
  texte: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label="Prochaine étape"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-[color-mix(in_oklab,var(--module-mandats)_25%,transparent)] bg-(--module-mandats-teinte) px-5 py-4"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-(--module-mandats)">
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{titre}</p>
        <p className="text-muted-foreground text-sm">{texte}</p>
      </div>
      {children}
    </section>
  );
}
