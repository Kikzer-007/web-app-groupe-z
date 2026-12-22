"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Revient à la page d'où l'on vient ; sans historique, à l'accueil. */
export function BoutonPagePrecedente() {
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        if (window.history.length > 1) {
          router.back();
        } else {
          router.push("/");
        }
      }}
    >
      <ArrowLeft aria-hidden="true" />
      Page précédente
    </Button>
  );
}
