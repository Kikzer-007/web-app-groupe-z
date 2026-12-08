import "server-only";
import { headers } from "next/headers";
import type { ContexteRequete } from "@/lib/db/contexte";
import { contexteDepuisEntetes } from "./contexte";

export { contexteDepuisEntetes, ENTETE_REQUETE_ID } from "./contexte";

/** Contexte de la requête HTTP en cours (composants serveur, actions, routes). */
export async function contexteRequete(): Promise<ContexteRequete> {
  return contexteDepuisEntetes(await headers());
}
