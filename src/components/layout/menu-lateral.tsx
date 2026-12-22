"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Briefcase,
  Calculator,
  CalendarDays,
  CalendarOff,
  ChartGantt,
  ClipboardCheck,
  Contact,
  FileText,
  FolderCheck,
  Gauge,
  Home,
  Inbox,
  KanbanSquare,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  ListTodo,
  ListTree,
  Monitor,
  PiggyBank,
  Route,
  ScrollText,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Tags,
  Target,
  Timer,
  Umbrella,
  Users,
  Workflow,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ElementMenu, SectionMenu } from "./navigation";

const ICONES = {
  accueil: Home,
  clients: Users,
  taches: ListTodo,
  temps: Timer,
  courtage: Umbrella,
  fiduciaire: Calculator,
  informatique: Monitor,
  administration: Shield,
  journal: ScrollText,
  regles: Workflow,
  pipeline: KanbanSquare,
  prospects: Target,
  offres: FileText,
  indicateurs_commerciaux: BarChart3,
  crm: SlidersHorizontal,
  echeances: CalendarDays,
  validation: ClipboardCheck,
  rubriques: FolderCheck,
  referentiels: ListTree,
  jours_feries: CalendarOff,
  capacite: Gauge,
  cockpit: LayoutDashboard,
  processus: Route,
  avancement: ChartGantt,
  collaborateurs: Contact,
  mandats: Briefcase,
  finances: PiggyBank,
  listes_controle: ListChecks,
  qualite: ShieldCheck,
  demandes: Inbox,
  categories_demande: Tags,
  acces: KeyRound,
} as const;

/**
 * Couleur de chaque module (jetons --module-* de globals.css). Les entités et la
 * gestion restent neutres : la couleur sert à savoir dans quel module on est.
 */
const MODULE: Record<ElementMenu["icone"], string> = {
  accueil: "accueil",
  clients: "clients",
  mandats: "mandats",
  avancement: "mandats",
  taches: "taches",
  temps: "taches",
  pipeline: "pipeline",
  prospects: "pipeline",
  offres: "pipeline",
  indicateurs_commerciaux: "pipeline",
  crm: "gestion",
  echeances: "echeances",
  validation: "mandats",
  collaborateurs: "equipe",
  courtage: "gestion",
  fiduciaire: "gestion",
  informatique: "gestion",
  administration: "gestion",
  journal: "gestion",
  regles: "gestion",
  rubriques: "gestion",
  referentiels: "gestion",
  jours_feries: "gestion",
  capacite: "equipe",
  cockpit: "gestion",
  processus: "gestion",
  finances: "gestion",
  listes_controle: "gestion",
  qualite: "gestion",
  demandes: "taches",
  categories_demande: "gestion",
  acces: "gestion",
};

function estActif(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Menu latéral. Les liens sont de vrais `<a>`, l'élément courant porte
 * `aria-current="page"`, chaque module a sa couleur.
 */
export function MenuLateral({
  sections,
  onNaviguer,
}: {
  sections: SectionMenu[];
  onNaviguer?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-5">
      {sections.map((section, i) => (
        <div key={section.titre ?? i}>
          {section.titre ? (
            <p className="text-muted-foreground mb-1.5 px-3 text-[0.7rem] font-medium tracking-[0.08em] uppercase">
              {section.titre}
            </p>
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {section.elements.map((el) => {
              const Icone = ICONES[el.icone];
              const actif = estActif(pathname, el.href);
              const couleur = MODULE[el.icone];
              return (
                <li key={el.href}>
                  <Link
                    href={el.href}
                    onClick={onNaviguer}
                    aria-current={actif ? "page" : undefined}
                    style={
                      {
                        "--m": `var(--module-${couleur})`,
                        "--mt": `var(--module-${couleur}-teinte)`,
                      } as CSSProperties
                    }
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-[0.9rem] font-medium transition-colors",
                      "hover:bg-muted focus-visible:bg-muted",
                      actif && "bg-(--mt) text-(--m) hover:bg-(--mt)",
                    )}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-[0.6rem] bg-(--mt) text-(--m)">
                      <Icone aria-hidden="true" className="size-4" />
                    </span>
                    <span>{el.libelle}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
