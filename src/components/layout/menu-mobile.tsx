"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MenuLateral } from "./menu-lateral";
import type { SectionMenu } from "./navigation";

/** Menu latéral dans un panneau, pour les petits écrans. */
export function MenuMobile({ sections }: { sections: SectionMenu[] }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Sheet open={ouvert} onOpenChange={setOuvert}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Ouvrir le menu">
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 p-4">
        <SheetHeader className="p-0 pb-4">
          <SheetTitle>Groupe Z</SheetTitle>
        </SheetHeader>
        <MenuLateral sections={sections} onNaviguer={() => setOuvert(false)} />
      </SheetContent>
    </Sheet>
  );
}
