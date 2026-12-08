import type { ReactNode } from "react";
import { EnTete } from "@/components/layout/en-tete";
import { MenuLateral } from "@/components/layout/menu-lateral";
import { construireMenu } from "@/components/layout/navigation";
import { requireUser } from "@/lib/auth/session";

/**
 * Coquille de l'application : menu latéral (desktop), en-tête, contenu.
 * Réservée aux collaborateurs connectés, actifs et dotés d'un rôle.
 */
export default async function LayoutApp({ children }: { children: ReactNode }) {
  const utilisateur = await requireUser();
  const sections = construireMenu(utilisateur);
  return (
    <div className="flex min-h-full">
      <aside className="border-border bg-muted/40 hidden w-64 shrink-0 flex-col border-r p-4 lg:flex">
        <p className="mb-6 px-3 text-lg font-semibold">Groupe Z</p>
        <MenuLateral sections={sections} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <EnTete utilisateur={utilisateur} sections={sections} />
        <main id="contenu" className="flex-1 p-6" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
