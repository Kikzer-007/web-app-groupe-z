"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Briefcase,
  Calculator,
  CalendarDays,
  ClipboardCheck,
  Contact,
  FolderCheck,
  ListTree,
  KeyRound,
  Home,
  KanbanSquare,
  ListTodo,
  Monitor,
  ScrollText,
  Shield,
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
  courtage: Umbrella,
  fiduciaire: Calculator,
  informatique: Monitor,
  administration: Shield,
  journal: ScrollText,
  regles: Workflow,
  pipeline: KanbanSquare,
  echeances: CalendarDays,
  validation: ClipboardCheck,
  rubriques: FolderCheck,
  referentiels: ListTree,
  collaborateurs: Contact,
  mandats: Briefcase,
  acces: KeyRound,
} as const;

const ACCENTS: Record<NonNullable<ElementMenu["entite"]>, string> = {
  courtage: "border-l-courtage text-courtage",
  fiduciaire: "border-l-fiduciaire text-fiduciaire",
  informatique: "border-l-informatique text-informatique",
};

function estActif(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Menu latéral. Les liens sont de vrais `<a>`, l'élément courant porte
 * `aria-current="page"`, la couleur d'accent suit l'entité.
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
    <nav aria-label="Navigation principale" className="flex flex-col gap-6">
      {sections.map((section, i) => (
        <div key={section.titre ?? i}>
          {section.titre ? (
            <p className="text-muted-foreground mb-2 px-3 text-xs font-semibold tracking-wide uppercase">
              {section.titre}
            </p>
          ) : null}
          <ul className="flex flex-col gap-1">
            {section.elements.map((el) => {
              const Icone = ICONES[el.icone];
              const actif = estActif(pathname, el.href);
              return (
                <li key={el.href}>
                  <Link
                    href={el.href}
                    onClick={onNaviguer}
                    aria-current={actif ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-md border-l-4 border-l-transparent px-3 py-2 text-sm font-medium transition-colors",
                      "hover:bg-muted focus-visible:bg-muted",
                      actif && "bg-muted",
                      actif && el.entite && ACCENTS[el.entite],
                      actif && !el.entite && "border-l-action text-action",
                    )}
                  >
                    <Icone aria-hidden="true" className="size-4 shrink-0" />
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
