"use client";

import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Bouton d'envoi d'un formulaire : désactivé pendant l'envoi, avec une roue
 * et un libellé « en cours » (évite le double envoi, montre que ça travaille).
 */
export function BoutonEnvoi({
  children,
  libelleEnCours,
  disabled,
  ...props
}: Omit<ComponentProps<typeof Button>, "type"> & {
  children: ReactNode;
  /** Libellé pendant l'envoi, par ex. « Ajout… ». Par défaut : le libellé normal. */
  libelleEnCours?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          {libelleEnCours ?? children}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
