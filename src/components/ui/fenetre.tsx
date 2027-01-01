"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useFormStatus } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { CircleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import {
  ciblesRestauration,
  erreurEnvoi,
  instantaneFormulaire,
  type DescriptionChamp,
  type Instantane,
} from "@/lib/formulaire/memoire";
import { cn } from "@/lib/utils";

type Variante = "default" | "outline" | "ghost" | "secondary" | "destructive";
type Taille = "default" | "sm" | "xs" | "icon" | "icon-sm";

export type Declencheur = {
  libelle: string;
  icone?: ReactNode;
  variante?: Variante;
  taille?: Taille;
  /** Bouton icône seule : le libellé devient l'étiquette accessible. */
  iconeSeule?: boolean;
  /**
   * Étiquette accessible quand le libellé visible est court ou ambigu
   * (« Retirer » dans une liste : « Retirer l'entité Z Fiduciaire »).
   */
  libelleAccessible?: string;
  className?: string;
};

/** Classes communes des fenêtres : `<dialog>` natif, centré, contenu qui défile. */
export const CLASSES_DIALOGUE =
  "m-auto max-h-[calc(100dvh-2rem)] rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:flex open:flex-col";

export function BoutonDeclencheur({
  declencheur,
  onClick,
}: {
  declencheur: Declencheur;
  onClick: () => void;
}) {
  const {
    libelle,
    icone,
    variante = "outline",
    taille,
    iconeSeule,
    libelleAccessible,
    className,
  } = declencheur;
  return (
    <Button
      type="button"
      variant={variante}
      size={taille ?? (iconeSeule ? "icon-sm" : "default")}
      onClick={onClick}
      aria-label={iconeSeule ? (libelleAccessible ?? libelle) : libelleAccessible}
      title={iconeSeule ? libelle : undefined}
      aria-haspopup="dialog"
      className={className}
    >
      {icone}
      {iconeSeule ? null : libelle}
    </Button>
  );
}

/** En-tête commun des fenêtres : titre, description, bouton « Fermer ». */
export function EnteteFenetre({
  id,
  titre,
  description,
  fermer,
}: {
  /** Préfixe des identifiants `${id}-titre` et `${id}-desc`. */
  id: string;
  titre: string;
  description?: ReactNode;
  fermer: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-7 pt-7">
      <div className="min-w-0">
        <h2 id={`${id}-titre`} className="text-xl [overflow-wrap:anywhere]">
          {titre}
        </h2>
        {description ? (
          <p
            id={`${id}-desc`}
            className="text-muted-foreground mt-1 text-sm [overflow-wrap:anywhere]"
          >
            {description}
          </p>
        ) : null}
      </div>
      <Button type="button" variant="ghost" size="icon" onClick={fermer} aria-label="Fermer">
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * Prévient quand l'envoi du formulaire se termine (`fermer` est appelé à la
 * fin de l'envoi). À placer dans le `<form>` : `useFormStatus` ne voit que
 * le formulaire parent.
 */
export function FermerApresEnvoi({ fermer }: { fermer: () => void }) {
  const { pending } = useFormStatus();
  const etaitEnCours = useRef(false);
  useEffect(() => {
    if (pending) etaitEnCours.current = true;
    else if (etaitEnCours.current) {
      etaitEnCours.current = false;
      fermer();
    }
  }, [pending, fermer]);
  return null;
}

/** Ouvre la fenêtre au chargement (lien « Ajouter » d'un bandeau, `?ajouter=…`). */
export function useOuvertureAuChargement(
  fenetre: React.RefObject<HTMLDialogElement | null>,
  ouvrir: boolean | undefined,
  avant?: () => void,
) {
  useEffect(() => {
    if (ouvrir && fenetre.current && !fenetre.current.open) {
      avant?.();
      fenetre.current.showModal();
    }
    // Une seule fois au montage : les changements suivants viennent de l'utilisateur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/* ------------------------------------------------------------------------ */
/* Ouverture depuis l'extérieur                                              */
/* ------------------------------------------------------------------------ */

const ouvertures = new Map<string, () => void>();

/**
 * Ouvre la fenêtre d'identifiant `id` si elle est dans la page (prop `id` de
 * `Fenetre`, `FenetreGuidee`…). Renvoie `false` sinon : l'appelant peut alors
 * naviguer vers la page qui l'ouvre au chargement.
 */
export function ouvrirFenetre(id: string): boolean {
  const ouvrir = ouvertures.get(id);
  if (!ouvrir) return false;
  ouvrir();
  return true;
}

/** Inscrit la fenêtre pour `ouvrirFenetre(id)`. Sans `id`, ne fait rien. */
export function useOuvertureExterne(id: string | undefined, ouvrir: () => void) {
  const derniere = useRef(ouvrir);
  useLayoutEffect(() => {
    derniere.current = ouvrir;
  });
  useEffect(() => {
    if (!id) return;
    const f = () => derniere.current();
    ouvertures.set(id, f);
    return () => {
      if (ouvertures.get(id) === f) ouvertures.delete(id);
    };
  }, [id]);
}

/* ------------------------------------------------------------------------ */
/* Saisie conservée en cas d'erreur (TAC-11, MAN-24)                         */
/* ------------------------------------------------------------------------ */

type ChampFormulaire = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function decrireChamp(el: Element): DescriptionChamp {
  if (
    !(
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement
    ) ||
    !el.name ||
    el.matches(":disabled")
  ) {
    return { genre: "ignore" };
  }
  if (el instanceof HTMLSelectElement) {
    return el.multiple ? { genre: "options", nom: el.name } : { genre: "valeur", nom: el.name };
  }
  if (el instanceof HTMLTextAreaElement) return { genre: "valeur", nom: el.name };
  switch (el.type) {
    case "checkbox":
    case "radio":
      return { genre: "case", nom: el.name, valeur: el.value };
    case "file":
    case "submit":
    case "button":
    case "reset":
    case "image":
      return { genre: "ignore" };
    case "hidden":
      return { genre: "valeur", nom: el.name, figee: true };
    default:
      return { genre: "valeur", nom: el.name };
  }
}

/**
 * Pose une valeur comme le ferait l'utilisateur : par le setter natif puis
 * les événements `input` / `change`, pour que les champs contrôlés par React
 * (`value` + `onChange`) mettent aussi leur état à jour.
 */
function poserValeur(el: ChampFormulaire, valeur: string) {
  if (el.value === valeur) return;
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
  if (setter) setter.call(el, valeur);
  else el.value = valeur;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function poserCoche(el: HTMLInputElement, coche: boolean) {
  if (el.checked === coche) return;
  // Case Radix (`ui/checkbox`) : la vraie case est le bouton, l'input caché le suit.
  const bouton = el.previousElementSibling;
  if (bouton instanceof HTMLButtonElement && bouton.getAttribute("role") === "checkbox") {
    bouton.click();
  } else if (coche || el.type === "checkbox") {
    el.click();
  } else {
    el.checked = false;
  }
}

/** Remet dans le formulaire les valeurs photographiées à l'envoi. */
export function restaurerFormulaire(formulaire: HTMLFormElement, instantane: Instantane) {
  const elements = [...formulaire.elements];
  const cibles = ciblesRestauration(elements.map(decrireChamp), instantane);
  cibles.forEach((cible, i) => {
    const el = elements[i];
    if (!cible || !el) return;
    if (cible.genre === "case" && el instanceof HTMLInputElement) poserCoche(el, cible.coche);
    else if (cible.genre === "valeur") poserValeur(el as ChampFormulaire, cible.valeur);
    else if (cible.genre === "options" && el instanceof HTMLSelectElement) {
      let change = false;
      for (const option of el.options) {
        const voulu = cible.selection.includes(option.value);
        if (option.selected !== voulu) {
          option.selected = voulu;
          change = true;
        }
      }
      if (change) el.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
}

export type ErreurAffichee = { message: string } | null;

/**
 * Dernier envoi d'une fenêtre, gardé hors de React. Après la redirection de
 * l'action serveur (`?erreur=` ajouté à l'adresse), Next.js remonte le contenu
 * de la page : la fenêtre est recréée et son état est perdu. La nouvelle
 * instance retrouve ici la saisie à remettre (même page et même titre ;
 * `useId` change au remontage).
 */
let dernierEnvoi: { cle: string; instantane: Instantane; heure: number } | null = null;
const DELAI_REPRISE_MS = 15_000;

/**
 * Suivi de l'envoi d'une fenêtre. Les actions serveur valident puis
 * redirigent vers la même page avec `?message=` (succès) ou `?erreur=`
 * (échec). À la fin de l'envoi :
 * - succès : la fenêtre se ferme, comme avant ;
 * - échec : la fenêtre reste ouverte (ou se rouvre), la saisie photographiée
 *   à l'envoi est remise dans les champs (React vide le formulaire après une
 *   action) et le message d'erreur s'affiche dans la fenêtre.
 *
 * Brancher `surEnvoi` sur `onSubmit` du formulaire et `terminer` sur
 * `<FermerApresEnvoi fermer={terminer} />` dans le formulaire.
 */
export function useSuiviEnvoi({
  fenetre,
  formulaire,
  apresEchec,
  titre,
}: {
  fenetre: RefObject<HTMLDialogElement | null>;
  formulaire: RefObject<HTMLFormElement | null>;
  /** Après la remise des valeurs (FenetreGuidee : revenir à la bonne étape). */
  apresEchec?: () => void;
  /** Titre de la fenêtre : sert, avec la position, à la retrouver après remontage. */
  titre: string;
}) {
  const cle = `${usePathname()}|${titre}`;
  const erreurUrl = erreurEnvoi(useSearchParams());
  const [erreur, setErreur] = useState<ErreurAffichee>(null);
  const instantane = useRef<Instantane | null>(null);
  const erreurUrlCourante = useRef(erreurUrl);
  const derniereDecision = useRef<string | null | undefined>(undefined);
  const finVeille = useRef(0);
  const apresEchecCourant = useRef(apresEchec);
  // Effets de mise en page : passent avant l'effet de fin d'envoi (enfant).
  useLayoutEffect(() => {
    erreurUrlCourante.current = erreurUrl;
    apresEchecCourant.current = apresEchec;
  });

  function decider(message: string | null) {
    derniereDecision.current = message;
    const dialogue = fenetre.current;
    if (!message) {
      setErreur(null);
      dialogue?.close();
      return;
    }
    setErreur({ message });
    if (dialogue && !dialogue.open) dialogue.showModal();
    const remettre = () => {
      const form = formulaire.current;
      if (form && instantane.current) restaurerFormulaire(form, instantane.current);
      apresEchecCourant.current?.();
    };
    remettre();
    // Second passage : champs apparus après la remise (choix qui en dévoile d'autres).
    requestAnimationFrame(remettre);
  }
  const deciderCourant = useRef(decider);
  useLayoutEffect(() => {
    deciderCourant.current = decider;
  });

  const terminer = useCallback(() => {
    // Si l'adresse change juste après la fin de l'envoi, on revoit la décision.
    finVeille.current = Date.now() + 2000;
    deciderCourant.current(erreurUrlCourante.current);
  }, []);

  useEffect(() => {
    if (Date.now() < finVeille.current && erreurUrl !== derniereDecision.current) {
      deciderCourant.current(erreurUrl);
    }
  }, [erreurUrl]);

  // Fenêtre recréée par la redirection : reprendre l'envoi refusé.
  useEffect(() => {
    const envoi = dernierEnvoi;
    if (!envoi || envoi.cle !== cle) return;
    if (Date.now() - envoi.heure > DELAI_REPRISE_MS) {
      dernierEnvoi = null;
      return;
    }
    if (!erreurUrlCourante.current) return; // succès : la fenêtre reste fermée
    dernierEnvoi = null;
    instantane.current = envoi.instantane;
    finVeille.current = Date.now() + 2000;
    deciderCourant.current(erreurUrlCourante.current);
  }, [cle]);

  const surEnvoi = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      instantane.current = instantaneFormulaire(new FormData(e.currentTarget));
      dernierEnvoi = { cle, instantane: instantane.current, heure: Date.now() };
      finVeille.current = 0;
      setErreur(null);
    },
    [cle],
  );

  /** À l'ouverture par l'utilisateur : formulaire et message remis à zéro. */
  const effacer = useCallback(() => {
    instantane.current = null;
    if (dernierEnvoi?.cle === cle) dernierEnvoi = null;
    finVeille.current = 0;
    setErreur(null);
  }, [cle]);

  return { erreur, surEnvoi, terminer, effacer };
}

/**
 * Message d'erreur dans une fenêtre, après un envoi refusé : annoncé
 * (`role="alert"`) et focalisé pour que le clavier reste dans la fenêtre.
 */
export function ErreurEnvoi({
  erreur,
  aide,
  className,
}: {
  erreur: ErreurAffichee;
  /** Phrase sous le message (par ex. « Votre saisie est conservée… »). */
  aide?: string;
  className?: string;
}) {
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (erreur) zone.current?.focus();
  }, [erreur]);
  if (!erreur) return null;
  return (
    <div
      ref={zone}
      tabIndex={-1}
      role="alert"
      className={cn(
        "border-danger/40 bg-danger/10 text-danger flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm outline-none",
        className,
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium break-words">{erreur.message}</p>
        {aide ? <p>{aide}</p> : null}
      </div>
    </div>
  );
}

export const AIDE_SAISIE_CONSERVEE = "Votre saisie est conservée : corrigez puis réessayez.";

/**
 * Fenêtre d'ajout ou de modification (refonte UX) : un bouton « + … » ouvre un
 * formulaire dans une fenêtre au lieu d'un bloc toujours ouvert dans la page.
 * Fenêtre native (`<dialog>`) : Échap ferme, le focus reste dedans. Le
 * formulaire part vers l'action serveur ; la fenêtre se ferme à la fin de
 * l'envoi s'il a réussi. S'il a échoué (`?erreur=`), elle reste ouverte avec
 * la saisie et le message d'erreur.
 */
export function Fenetre({
  id: identifiant,
  declencheur,
  titre,
  description,
  action,
  cache,
  children,
  libelleValider,
  libelleEnCours,
  ouvrirAuChargement,
  large = false,
  destructif = false,
}: {
  /** Identifiant pour l'ouvrir d'ailleurs avec `ouvrirFenetre(id)`. */
  id?: string;
  declencheur: Declencheur;
  titre: string;
  description?: ReactNode;
  action: (formData: FormData) => void | Promise<void>;
  /** Champs cachés (identifiants) envoyés avec le formulaire. */
  cache?: ReactNode;
  children: ReactNode;
  libelleValider: string;
  libelleEnCours?: string;
  ouvrirAuChargement?: boolean;
  large?: boolean;
  destructif?: boolean;
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  const formulaire = useRef<HTMLFormElement>(null);
  const suivi = useSuiviEnvoi({ fenetre, formulaire, titre });
  useOuvertureAuChargement(fenetre, ouvrirAuChargement);

  function ouvrir() {
    suivi.effacer();
    formulaire.current?.reset();
    fenetre.current?.showModal();
  }
  useOuvertureExterne(identifiant, ouvrir);
  function fermer() {
    fenetre.current?.close();
  }

  return (
    <>
      <BoutonDeclencheur declencheur={declencheur} onClick={ouvrir} />
      <dialog
        ref={fenetre}
        id={identifiant}
        aria-labelledby={`${id}-titre`}
        aria-describedby={description ? `${id}-desc` : undefined}
        className={cn(
          CLASSES_DIALOGUE,
          large ? "w-[min(44rem,calc(100vw-2rem))]" : "w-[min(32rem,calc(100vw-2rem))]",
        )}
      >
        <form
          ref={formulaire}
          action={action}
          onSubmit={suivi.surEnvoi}
          className="flex min-h-0 flex-col"
        >
          {cache}
          <FermerApresEnvoi fermer={suivi.terminer} />
          <EnteteFenetre id={id} titre={titre} description={description} fermer={fermer} />
          <div className="min-h-0 space-y-4 overflow-y-auto px-7 py-6">{children}</div>
          <ErreurEnvoi erreur={suivi.erreur} aide={AIDE_SAISIE_CONSERVEE} className="mx-7 mb-4" />
          <div className="border-border flex items-center justify-end gap-3 border-t px-7 py-4">
            <Button type="button" variant="outline" onClick={fermer}>
              Annuler
            </Button>
            <BoutonEnvoi
              libelleEnCours={libelleEnCours}
              variant={destructif ? "destructive" : "default"}
            >
              {libelleValider}
            </BoutonEnvoi>
          </div>
        </form>
      </dialog>
    </>
  );
}
