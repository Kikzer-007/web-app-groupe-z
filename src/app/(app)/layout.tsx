import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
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
      <aside className="border-border hidden w-64 shrink-0 flex-col border-r bg-white px-3 py-5 lg:flex">
        <Link href="/" className="mb-6 px-3" aria-label="Groupe Z">
          {/* Logo officiel de la charte, non modifié. */}
          <Image
            src="/logo-groupe-z.svg"
            alt=""
            width={150}
            height={42}
            unoptimized
            priority
            className="h-9 w-auto"
          />
        </Link>
        <MenuLateral sections={sections} />
      </aside>
      <div className="bg-fond flex min-w-0 flex-1 flex-col">
        <EnTete utilisateur={utilisateur} sections={sections} />
        <main id="contenu" className="flex-1 px-6 py-8 lg:px-10" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
