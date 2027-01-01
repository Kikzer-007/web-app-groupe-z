"use client";

import { useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  LIBELLES_CONTRE_PRESTATIONS,
  LIBELLES_METHODE_TVA,
  LIBELLES_PERIODICITE,
} from "@/lib/mandats/regles";

type Valeurs = {
  tvaAssujetti: boolean | null;
  tvaMethode: string | null;
  tvaContrePrestations: string | null;
  tvaPeriodicite: string | null;
};

/**
 * Volet TVA de la fenêtre « Modifier le mandat » : méthode, contre-prestations
 * et périodicité ne se remplissent que pour un client assujetti ; sinon ils
 * sont désactivés (et donc vidés à l'enregistrement).
 */
export function ChampsTva({ valeurs }: { valeurs: Valeurs }) {
  const initial = valeurs.tvaAssujetti === null ? "" : valeurs.tvaAssujetti ? "oui" : "non";
  const [assujetti, setAssujetti] = useState(initial);
  const choix = useRef<HTMLSelectElement>(null);

  // La fenêtre remet le formulaire à zéro à chaque ouverture : suivre ce retour.
  useEffect(() => {
    const formulaire = choix.current?.form;
    if (!formulaire) return;
    const remettre = () => setAssujetti(initial);
    formulaire.addEventListener("reset", remettre);
    return () => formulaire.removeEventListener("reset", remettre);
  }, [initial]);

  // Même règle que le serveur : le détail ne se remplit que pour un client assujetti.
  const detail = assujetti === "oui";
  return (
    <fieldset className="border-border grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">TVA</legend>
      <div className="space-y-1.5">
        <Label htmlFor="tvaAssujetti">Assujetti</Label>
        <NativeSelect
          ref={choix}
          id="tvaAssujetti"
          name="tvaAssujetti"
          defaultValue={initial}
          onChange={(e) => setAssujetti(e.target.value)}
          className="w-full"
        >
          <NativeSelectOption value="">Non renseigné</NativeSelectOption>
          <NativeSelectOption value="oui">Oui</NativeSelectOption>
          <NativeSelectOption value="non">Non</NativeSelectOption>
        </NativeSelect>
      </div>
      {detail ? null : (
        <p id="tva-detail-aide" className="text-muted-foreground self-end text-xs sm:pb-2">
          {assujetti === "non"
            ? "Client non assujetti : le reste du volet TVA ne s'applique pas."
            : "Choisissez « Oui » pour renseigner la méthode, les contre-prestations et la périodicité."}
        </p>
      )}
      <ChoixTva
        id="tvaMethode"
        libelle="Méthode"
        valeur={valeurs.tvaMethode}
        libelles={LIBELLES_METHODE_TVA}
        desactive={!detail}
      />
      <ChoixTva
        id="tvaContrePrestations"
        libelle="Contre-prestations"
        valeur={valeurs.tvaContrePrestations}
        libelles={LIBELLES_CONTRE_PRESTATIONS}
        desactive={!detail}
      />
      <ChoixTva
        id="tvaPeriodicite"
        libelle="Périodicité des décomptes"
        valeur={valeurs.tvaPeriodicite}
        libelles={LIBELLES_PERIODICITE}
        desactive={!detail}
      />
    </fieldset>
  );
}

function ChoixTva({
  id,
  libelle,
  valeur,
  libelles,
  desactive,
}: {
  id: string;
  libelle: string;
  valeur: string | null;
  libelles: Readonly<Record<string, string>>;
  desactive: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{libelle}</Label>
      <NativeSelect
        id={id}
        name={id}
        defaultValue={valeur ?? ""}
        className="w-full"
        disabled={desactive}
        aria-describedby={desactive ? "tva-detail-aide" : undefined}
      >
        <NativeSelectOption value="">—</NativeSelectOption>
        {Object.entries(libelles).map(([code, l]) => (
          <NativeSelectOption key={code} value={code}>
            {l}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
