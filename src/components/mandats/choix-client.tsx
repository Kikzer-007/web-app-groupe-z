"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type ClientPossible = { id: string; nom: string; numeroGroupe: string };

const normaliser = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Choix du client d'un nouveau mandat : une liste filtrée par un champ de
 * recherche (nom ou numéro). Seuls les clients sans mandat fiduciaire en cours
 * sont proposés.
 */
export function ChoixClient({ clients }: { clients: readonly ClientPossible[] }) {
  const [filtre, setFiltre] = useState("");
  const f = normaliser(filtre.trim());
  const visibles = f
    ? clients.filter((c) => normaliser(`${c.nom} ${c.numeroGroupe}`).includes(f))
    : clients;
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="nouveau-mandat-recherche">Chercher un client</Label>
        <Input
          id="nouveau-mandat-recherche"
          type="search"
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
          placeholder="ex. Saussure ou Z-000017"
          autoComplete="off"
          aria-describedby="nouveau-mandat-recherche-resultat"
        />
        <p
          id="nouveau-mandat-recherche-resultat"
          aria-live="polite"
          className="text-muted-foreground text-xs"
        >
          {clients.length === 0
            ? "Aucun client sans mandat fiduciaire en cours : rien à proposer."
            : f
              ? `${visibles.length} client${visibles.length > 1 ? "s" : ""} sur ${clients.length}.`
              : `${clients.length} client${clients.length > 1 ? "s" : ""} proposé${clients.length > 1 ? "s" : ""}.`}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nouveau-mandat-client">Client</Label>
        <NativeSelect
          id="nouveau-mandat-client"
          name="clientId"
          className="w-full"
          defaultValue=""
          required
          aria-describedby="nouveau-mandat-client-aide"
        >
          <NativeSelectOption value="" disabled>
            {visibles.length === 0 ? "Aucun client ne correspond" : "Choisir…"}
          </NativeSelectOption>
          {visibles.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.nom} ({c.numeroGroupe})
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p id="nouveau-mandat-client-aide" className="text-muted-foreground text-xs">
          Seuls les clients sans mandat fiduciaire en cours sont proposés.
        </p>
      </div>
    </div>
  );
}
