import type { Metadata } from "next";
import { z } from "zod";
import { ListeAcces } from "@/components/acces/liste-acces";
import { chargerAccesGroupe } from "@/lib/acces/service";
import { exiger } from "@/lib/authz";
import { enregistrerAccesGroupeAction, supprimerAccesGroupeAction } from "./actions";

export const metadata: Metadata = { title: "Accès du groupe" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional().catch(undefined),
  erreur: z.string().max(200).optional().catch(undefined),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Accès en ligne du groupe (logiciels, fournisseurs, administrations) :
 * réservés à `acces.interne` (décision du 14.12.2026). Les mots de passe
 * restent dans Bitwarden ; la page garde l'identifiant et les liens.
 */
export default async function PageAccesGroupe({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("acces.interne", "/acces");
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const acces = await chargerAccesGroupe(db);
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Accès du groupe
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Comptes internes du groupe : identifiant, lien du site et lien de la fiche Bitwarden. Les
          mots de passe ne sont jamais enregistrés ici. Chaque modification est journalisée.
        </p>
      </div>
      {recherche.message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {recherche.message}
        </p>
      ) : null}
      {recherche.erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {recherche.erreur}
        </p>
      ) : null}
      <ListeAcces
        acces={acces}
        gerables={utilisateur.permissions.includes("acces.interne")}
        entitesChoix={["courtage", "fiduciaire", "informatique"]}
        actions={{
          enregistrer: enregistrerAccesGroupeAction,
          supprimer: supprimerAccesGroupeAction,
        }}
      />
    </section>
  );
}
