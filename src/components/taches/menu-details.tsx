"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Menu repliable fondé sur `<details>` (fonctionne sans JavaScript). Avec
 * JavaScript : Échap le referme et rend le focus au bouton du menu, un clic
 * ou le focus hors du menu le referme. Une fenêtre ouverte depuis le menu
 * (confirmation d'annulation) garde la main : Échap ferme d'abord la fenêtre.
 */
export function MenuDetails({
  resume,
  classeResume,
  titre,
  className,
  children,
}: {
  resume: ReactNode;
  classeResume?: string;
  /** Infobulle du bouton du menu (le nom accessible vient de `resume`). */
  titre?: string;
  className?: string;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const element = menu.current;
    if (!element) return;
    const fenetreOuverte = () => element.querySelector("dialog[open]") !== null;
    const fermerSiDehors = (e: Event) => {
      if (!element.open || fenetreOuverte()) return;
      if (e.target instanceof Node && !element.contains(e.target)) element.open = false;
    };
    const fermerParEchap = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !element.open) return;
      if (e.target instanceof Element && e.target.closest("dialog")) return;
      e.preventDefault();
      element.open = false;
      element.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", fermerSiDehors);
    document.addEventListener("focusin", fermerSiDehors);
    element.addEventListener("keydown", fermerParEchap);
    return () => {
      document.removeEventListener("pointerdown", fermerSiDehors);
      document.removeEventListener("focusin", fermerSiDehors);
      element.removeEventListener("keydown", fermerParEchap);
    };
  }, []);

  return (
    <details ref={menu} className={className}>
      <summary className={classeResume} title={titre}>
        {resume}
      </summary>
      {children}
    </details>
  );
}
