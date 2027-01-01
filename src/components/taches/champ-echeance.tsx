"use client";

import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Date locale au format des champs `date` (AAAA-MM-JJ), décalée de `jours`. */
function jourDans(jours: number): string {
  const d = new Date();
  d.setDate(d.getDate() + jours);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const jj = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${jj}`;
}

const RACCOURCIS = [
  { libelle: "Aujourd'hui", jours: 0 },
  { libelle: "Demain", jours: 1 },
  { libelle: "Dans une semaine", jours: 7 },
] as const;

/**
 * Échéance d'une tâche avec raccourcis (aujourd'hui, demain, dans une
 * semaine) : un clic remplit la date, qu'on peut encore changer à la main.
 */
export function ChampEcheance({ id, defaultValue }: { id: string; defaultValue?: string }) {
  const champ = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Échéance</Label>
      <Input ref={champ} id={id} name="echeance" type="date" defaultValue={defaultValue} />
      <div role="group" aria-label="Raccourcis d'échéance" className="flex flex-wrap gap-1.5">
        {RACCOURCIS.map((r) => (
          <button
            key={r.jours}
            type="button"
            onClick={() => {
              if (champ.current) champ.current.value = jourDans(r.jours);
            }}
            className="hover:bg-muted focus-visible:ring-ring/50 rounded-full border px-2.5 py-0.5 text-xs font-medium outline-none focus-visible:ring-3"
          >
            {r.libelle}
          </button>
        ))}
      </div>
    </div>
  );
}
