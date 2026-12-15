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
