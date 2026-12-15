import Link from "next/link";
import { LogOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { deconnexion } from "@/lib/auth/actions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { MenuMobile } from "./menu-mobile";
import type { SectionMenu } from "./navigation";

/** En-tête : titre, identité du collaborateur, badges d'entités, déconnexion. */
export function EnTete({
  utilisateur,
  sections,
}: {
  utilisateur: UtilisateurConnecte;
  sections: SectionMenu[];
}) {
  return (
    <header className="border-border bg-background flex h-14 items-center gap-3 border-b px-4">
      <MenuMobile sections={sections} />
      <p className="text-base font-semibold lg:hidden">Groupe Z</p>
      <div className="ml-auto flex items-center gap-3">
        <div
          role="group"
          className="hidden items-center gap-1 sm:flex"
          aria-label="Entités accessibles"
        >
          {utilisateur.entites.map((code) => (
            <Badge key={code} className={`${ENTITES_UI[code].couleurFond} text-white`}>
              {ENTITES_UI[code].libelle}
            </Badge>
          ))}
        </div>
        <div className="text-right leading-tight">
          <p className="text-sm font-medium">
            <Link href="/compte" className="hover:underline">
              {utilisateur.prenom} {utilisateur.nom}
            </Link>
          </p>
          <p className="text-muted-foreground text-xs">
            {utilisateur.libellesRoles.length > 0
              ? utilisateur.libellesRoles.join(", ")
              : "Sans rôle"}
          </p>
        </div>
        <form action={deconnexion}>
          <Button type="submit" variant="outline" size="sm">
            <LogOut aria-hidden="true" />
            <span>Se déconnecter</span>
          </Button>
        </form>
      </div>
    </header>
  );
}
