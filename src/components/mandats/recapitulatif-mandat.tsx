"use client";

import { useEffect, useRef, useState } from "react";

type Recap = { client: string; responsable: string; prestations: string[]; remarques: string };

const VIDE: Recap = { client: "", responsable: "", prestations: [], remarques: "" };

/** Texte de l'option choisie d'une liste du formulaire. */
function optionChoisie(form: HTMLFormElement, nom: string): string {
  const liste = form.elements.namedItem(nom);
  return liste instanceof HTMLSelectElement ? (liste.selectedOptions[0]?.text ?? "") : "";
}

function lire(form: HTMLFormElement): Recap {
  const prestations = [
    ...form.querySelectorAll<HTMLInputElement>('input[name="prestationIds"]:checked'),
  ].map((c) => c.labels?.[0]?.textContent ?? c.value);
  const remarques = form.elements.namedItem("remarques");
  return {
    client: optionChoisie(form, "clientId"),
    responsable: optionChoisie(form, "responsableId"),
    prestations,
    remarques: remarques instanceof HTMLTextAreaElement ? remarques.value.trim() : "",
  };
}

/**
 * Dernière étape de la création d'un mandat : relit les choix du formulaire
 * (suivis à chaque saisie) pour les montrer avant de créer.
 */
export function RecapitulatifMandat({ client }: { client?: string }) {
  const ici = useRef<HTMLDivElement>(null);
  const [recap, setRecap] = useState<Recap>(VIDE);

  useEffect(() => {
    const form = ici.current?.closest("form");
    if (!form) return;
    const relire = () => setRecap(lire(form));
    // Après une remise à zéro, les champs ne reprennent leur valeur qu'ensuite.
    const apresRemise = () => setTimeout(relire);
    relire();
    form.addEventListener("input", relire);
    form.addEventListener("change", relire);
    form.addEventListener("reset", apresRemise);
    return () => {
      form.removeEventListener("input", relire);
      form.removeEventListener("change", relire);
      form.removeEventListener("reset", apresRemise);
    };
  }, []);

  return (
    <div ref={ici} className="space-y-3">
      <dl className="bg-muted/40 divide-border divide-y rounded-lg px-4 text-sm">
        {[
          ["Client", client ?? recap.client],
          ["Responsable", recap.responsable],
          [
            "Prestations",
            recap.prestations.length > 0 ? recap.prestations.join(", ") : "Aucune pour l'instant",
          ],
          ...(recap.remarques ? [["Remarques", recap.remarques]] : []),
        ].map(([terme, valeur]) => (
          <div key={terme} className="grid grid-cols-[8rem_1fr] gap-2 py-2">
            <dt className="text-muted-foreground">{terme}</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-line">
              {valeur || "—"}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground text-sm">
        Le mandat est créé en préparation. Vous l&apos;activerez depuis sa fiche, où se règlent
        aussi la facturation, la TVA et l&apos;équipe.
      </p>
    </div>
  );
}
