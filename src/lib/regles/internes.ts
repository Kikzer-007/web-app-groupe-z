import "server-only";
import type { ContexteAcces } from "@/lib/db";
import { emettreEvenementInterne } from "./executer";

/**
 * Événements internes de la web-app (phase 3) : ce que l'application sait
 * elle-même sans synchronisation. Chaque fonction est idempotente (clé externe
 * stable) et ne fait jamais échouer l'action métier qui l'appelle : une panne
 * du moteur est journalisée et l'événement reste `a_traiter` ou `erreur`, le
 * cron le reprend.
 */

async function sansEchec(nom: string, f: () => Promise<unknown>): Promise<void> {
  try {
    await f();
  } catch (e) {
    console.error(`[regles] ${nom} : ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Client société créé dans l'application → règle « forfait informatique Netzys ». */
export async function signalerSocieteCreee(
  client: {
    id: string;
    raisonSociale: string | null | undefined;
    formeJuridique: string | null | undefined;
  },
  requete?: ContexteAcces["requete"],
): Promise<void> {
  await sansEchec("societe_creee", () =>
    emettreEvenementInterne(
      {
        type: "societe_creee",
        clientId: client.id,
        cleExterne: `client:${client.id}:societe_creee`,
        donnees: {
          raisonSociale: client.raisonSociale ?? undefined,
          formeJuridique: client.formeJuridique ?? undefined,
          dateCreation: new Date().toISOString().slice(0, 10),
        },
      },
      { requete },
    ),
  );
}

/** Relation fiduciaire d'un client passée à « actif » → même règle. */
export async function signalerMandatFiduciaire(
  clientId: string,
  mandat: { services: readonly string[]; depuis?: Date | null },
  requete?: ContexteAcces["requete"],
): Promise<void> {
  const depuis = mandat.depuis ? mandat.depuis.toISOString().slice(0, 10) : undefined;
  await sansEchec("mandat_fiduciaire_nouveau", () =>
    emettreEvenementInterne(
      {
        type: "mandat_fiduciaire_nouveau",
        clientId,
        cleExterne: `client:${clientId}:mandat_fiduciaire:${depuis ?? "sans-date"}`,
        donnees: { services: [...mandat.services], depuis },
      },
      { requete },
    ),
  );
}
