import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Modules de l'application, chacun avec sa couleur (jetons --module-* de globals.css). */
export type Module =
  "accueil" | "clients" | "mandats" | "taches" | "echeances" | "pipeline" | "equipe" | "gestion";

/** Variables CSS --m (couleur pleine) et --mt (teinte) du module, pour ses descendants. */
export function couleursModule(module: Module): CSSProperties {
  return {
    "--m": `var(--module-${module})`,
    "--mt": `var(--module-${module}-teinte)`,
  } as CSSProperties;
}

/** Pastille d'icône aux couleurs du module (décorative). */
export function PastilleModule({
  module,
  children,
  taille = "md",
}: {
  module: Module;
  children: ReactNode;
  taille?: "md" | "lg";
}) {
  return (
    <span
      aria-hidden="true"
      style={couleursModule(module)}
      className={cn(
        "grid shrink-0 place-items-center bg-(--mt) text-(--m)",
        taille === "lg"
          ? "size-12 rounded-2xl [&_svg]:size-6"
          : "size-8 rounded-[0.6rem] [&_svg]:size-4",
      )}
    >
      {children}
    </span>
  );
}

/**
 * Grande action de l'accueil : pastille du module, titre et précision, le tout
 * cliquable. Le contour prend la couleur du module au survol et au focus.
 */
export function ActionRapide({
  href,
  module,
  icone,
  titre,
  precision,
}: {
  href: string;
  module: Module;
  icone: ReactNode;
  titre: string;
  precision: string;
}) {
  return (
    <Link
      href={href}
      style={couleursModule(module)}
      className="flex items-center gap-4 rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 transition-shadow hover:ring-2 hover:ring-(--m) focus-visible:ring-2 focus-visible:ring-(--m)"
    >
      <PastilleModule module={module} taille="lg">
        {icone}
      </PastilleModule>
      <span>
        <span className="font-heading block text-base font-semibold">{titre}</span>
        <span className="text-muted-foreground text-sm">{precision}</span>
      </span>
    </Link>
  );
}

/**
 * En-tête d'un écran de module (refonte UX) : pastille, titre h1, phrase
 * d'explication et actions à droite.
 */
export function EnTeteModule({
  module,
  icone,
  titre,
  description,
  actions,
}: {
  module: Module;
  icone: ReactNode;
  titre: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <PastilleModule module={module} taille="lg">
          {icone}
        </PastilleModule>
        <div>
          <h1 id="titre" className="text-3xl">
            {titre}
          </h1>
          {description ? (
            <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Chiffre clé d'un écran : une valeur, un libellé, une couleur d'accent facultative. */
export function ChiffreCle({
  valeur,
  libelle,
  ton = "neutre",
}: {
  valeur: number;
  libelle: string;
  ton?: "neutre" | "alerte" | "attention" | "module";
}) {
  return (
    <div className="rounded-2xl bg-white px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
      <p
        className={cn(
          "font-heading text-3xl font-semibold",
          ton === "alerte" && valeur > 0 && "text-danger",
          ton === "attention" && valeur > 0 && "text-(--module-taches)",
          ton === "module" && "text-(--m)",
        )}
      >
        {valeur}
      </p>
      <p className="text-muted-foreground text-sm">{libelle}</p>
    </div>
  );
}
