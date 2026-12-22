"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { FenetreGuidee } from "@/components/ui/fenetre-guidee";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/**
 * Fenêtre guidée « Signaler un événement » (refonte UX) : étape 1, le type ;
 * étape 2, les champs de ce type (rendus côté serveur, passés par type).
 * Même contrat que l'ancien formulaire : `clientId`, `type` et les champs du
 * type partent vers la même action serveur. `typeInitial` (paramètre `type`
 * de l'adresse, par ex. après un refus) rouvre la fenêtre avec ce type.
 */
export function FenetreEvenement({
  action,
  clientId,
  options,
  champs,
  typeInitial,
}: {
  action: (formData: FormData) => Promise<void>;
  clientId: string;
  options: readonly { valeur: string; libelle: string }[];
  champs: Readonly<Record<string, ReactNode>>;
  typeInitial?: string;
}) {
  const [type, setType] = useState(typeInitial ?? "");
  const choix = useRef<HTMLSelectElement>(null);

  // La fenêtre remet son formulaire à zéro à chaque ouverture : le type suit.
  useEffect(() => {
    const formulaire = choix.current?.form;
    if (!formulaire) return;
    const reinitialiser = () => setType(typeInitial ?? "");
    formulaire.addEventListener("reset", reinitialiser);
    return () => formulaire.removeEventListener("reset", reinitialiser);
  }, [typeInitial]);

  return (
    <FenetreGuidee
      declencheur={{
        libelle: "Signaler un événement",
        icone: <Plus aria-hidden="true" />,
        variante: "default",
      }}
      titre="Signaler un événement"
      action={action}
      cache={
        <>
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="type" value={type} />
        </>
      }
      libelleValider="Signaler l'événement"
      libelleEnCours="Signalement…"
      ouvrirAuChargement={Boolean(typeInitial)}
      etapes={[
        {
          titre: "Quel événement ?",
          explication: "Le fait métier à signaler aux autres entités.",
          contenu: (
            <div className="space-y-1">
              <Label htmlFor="evenement-type">Type d&apos;événement</Label>
              <NativeSelect
                ref={choix}
                id="evenement-type"
                className="w-full"
                required
                defaultValue={typeInitial ?? ""}
                onChange={(e) => setType(e.target.value)}
              >
                <NativeSelectOption value="">Choisir…</NativeSelectOption>
                {options.map((o) => (
                  <NativeSelectOption key={o.valeur} value={o.valeur}>
                    {o.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ),
        },
        {
          titre: "Les détails",
          explication: "Ces informations alimentent les règles qui se déclenchent.",
          contenu: type ? champs[type] : null,
        },
      ]}
    />
  );
}
