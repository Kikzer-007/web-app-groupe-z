"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Dates « Reçue le » et « Échéance » d'une nouvelle demande : l'échéance ne
 * peut pas précéder la réception (contrainte `demande_client_echeance`), le
 * navigateur le signale avant l'envoi.
 */
export function DatesDemande({
  prefixe,
  className,
  aideRecue = false,
}: {
  prefixe: string;
  className?: string;
  /** Affiche « Vide : aujourd'hui » sous « Reçue le ». */
  aideRecue?: boolean;
}) {
  const [recue, setRecue] = useState("");
  const champRecue = useRef<HTMLInputElement>(null);
  const id = (champ: string) => `${prefixe}-${champ}`;
  // La fenêtre vide le formulaire à chaque ouverture : la borne suit.
  useEffect(() => {
    const formulaire = champRecue.current?.form;
    if (!formulaire) return;
    const vider = () => setRecue("");
    formulaire.addEventListener("reset", vider);
    return () => formulaire.removeEventListener("reset", vider);
  }, []);
  return (
    <div className={className}>
      <div className="space-y-1.5">
        <Label htmlFor={id("recue")}>Reçue le</Label>
        <Input
          id={id("recue")}
          ref={champRecue}
          name="recueLe"
          type="date"
          onChange={(e) => setRecue(e.target.value)}
          aria-describedby={aideRecue ? id("recue-aide") : undefined}
        />
        {aideRecue ? (
          <p id={id("recue-aide")} className="text-muted-foreground text-xs">
            Vide : aujourd&apos;hui.
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("echeance")}>Échéance</Label>
        <Input
          id={id("echeance")}
          name="echeance"
          type="date"
          min={recue || undefined}
          aria-describedby={id("echeance-aide")}
        />
        <p id={id("echeance-aide")} className="text-muted-foreground text-xs">
          Vide : selon le délai de la catégorie, en jours ouvrables. Pas avant la réception.
        </p>
      </div>
    </div>
  );
}
