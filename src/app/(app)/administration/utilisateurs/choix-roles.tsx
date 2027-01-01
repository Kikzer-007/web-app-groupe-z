"use client";

import { useCallback, useEffect, useRef } from "react";

export type RoleProposable = { code: string; libelle: string; description: string | null };

const MESSAGE_AUCUN_ROLE =
  "Choisissez au moins un rôle : sans rôle, le compte ne peut rien ouvrir.";

/**
 * Choix des rôles d'un nouveau compte (ADM-11) : au moins un rôle est exigé
 * avant de passer à l'étape suivante. Cases natives : la fenêtre guidée vérifie
 * l'étape avec `reportValidity`, qui affiche le message sur la première case.
 */
export function ChoixRoles({ roles }: { roles: readonly RoleProposable[] }) {
  const groupe = useRef<HTMLFieldSetElement>(null);

  const verifier = useCallback(() => {
    const cases = [
      ...(groupe.current?.querySelectorAll<HTMLInputElement>('input[name="roles"]') ?? []),
    ];
    const aucun = !cases.some((c) => c.checked);
    cases.forEach((c, i) => c.setCustomValidity(aucun && i === 0 ? MESSAGE_AUCUN_ROLE : ""));
  }, []);

  useEffect(() => {
    verifier();
    // La fenêtre vide le formulaire à chaque ouverture : l'événement « reset »
    // part avant la remise à zéro, d'où la vérification au tour suivant.
    const formulaire = groupe.current?.form;
    const apresRemiseAZero = () => window.setTimeout(verifier, 0);
    formulaire?.addEventListener("reset", apresRemiseAZero);
    return () => formulaire?.removeEventListener("reset", apresRemiseAZero);
  }, [verifier]);

  if (roles.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Aucun rôle actif : créez d&apos;abord un rôle.
      </p>
    );
  }
  return (
    <fieldset ref={groupe} onChange={verifier} className="max-h-72 space-y-3 overflow-y-auto pr-1">
      <legend className="sr-only">Rôles</legend>
      {roles.map((r) => (
        <div key={r.code} className="flex items-start gap-3">
          <input
            type="checkbox"
            id={`nouveau-role-${r.code}`}
            name="roles"
            value={r.code}
            aria-describedby={r.description ? `nouveau-role-${r.code}-desc` : undefined}
            className="accent-primary mt-0.5 size-4 shrink-0"
          />
          <div className="min-w-0 space-y-0.5 break-words">
            <label htmlFor={`nouveau-role-${r.code}`} className="text-sm font-medium">
              {r.libelle}
            </label>
            {r.description ? (
              <p id={`nouveau-role-${r.code}-desc`} className="text-muted-foreground text-xs">
                {r.description}
              </p>
            ) : null}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
