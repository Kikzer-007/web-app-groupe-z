import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { FormulaireRubrique } from "@/components/dossier/formulaire-rubrique";
import { Badge } from "@/components/ui/badge";
import { exiger } from "@/lib/authz";
import { LIBELLES_CATEGORIE_DOCUMENT } from "@/lib/clients/referentiels";
import { chargerRubriques } from "@/lib/dossier/service";
import { enregistrerRubriqueAction } from "./actions";

export const metadata: Metadata = { title: "Pièces du dossier permanent" };

const schemaRecherche = z.object({
  message: z.string().max(200).optional().catch(undefined),
  erreur: z.string().max(200).optional().catch(undefined),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Liste des pièces du dossier permanent (décision du 14.12.2026) : tenue par
 * la direction (`rubrique.gerer`). Une rubrique retirée est désactivée, jamais
 * supprimée : les fiches qui la portent gardent leur historique.
 */
export default async function PageRubriques({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("rubrique.gerer", "/administration/rubriques");
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const rubriques = await chargerRubriques(db);
  const actives = rubriques.filter((r) => r.active);
  const retirees = rubriques.filter((r) => !r.active);
  const prochainOrdre = Math.max(0, ...rubriques.map((r) => r.ordre)) + 10;
  const peutAdministrer = utilisateur.permissions.includes("utilisateur.gerer");
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        {peutAdministrer ? (
          <>
            <Link href="/administration" className="hover:underline">
              Administration
            </Link>
            <span aria-hidden="true"> / </span>
          </>
        ) : null}
        <span aria-current="page">Pièces du dossier permanent</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Pièces du dossier permanent
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {actives.length} rubrique{actives.length > 1 ? "s" : ""} active
          {actives.length > 1 ? "s" : ""}. Chaque fiche client de la fiduciaire affiche ces
          rubriques dans cet ordre (onglet Fiduciaire, dossier permanent). Retirer une rubrique la
          masque des fiches qui ne l&apos;ont pas encore renseignée ; les autres la gardent. Chaque
          modification est journalisée.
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

      <details className="border-border rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">Ajouter une rubrique</summary>
        <FormulaireRubrique action={enregistrerRubriqueAction} ordreParDefaut={prochainOrdre} />
      </details>

      {[
        { titre: "Rubriques actives", liste: actives },
        { titre: "Rubriques retirées", liste: retirees },
      ].map(({ titre, liste }) =>
        liste.length === 0 && titre === "Rubriques retirées" ? null : (
          <section key={titre} aria-label={titre} className="space-y-2">
            <h2 className="text-lg font-semibold">{titre}</h2>
            <ul className="divide-border divide-y">
              {liste.map((r) => (
                <li key={r.id} className="space-y-2 py-3 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground w-10 tabular-nums">{r.ordre}</span>
                    <span className="font-medium">{r.libelle}</span>
                    <Badge variant="outline">
                      {LIBELLES_CATEGORIE_DOCUMENT[r.categorieDocument]}
                    </Badge>
                    <span className="text-muted-foreground text-xs">
                      {r._count.pieces} fiche{r._count.pieces > 1 ? "s" : ""} renseignée
                      {r._count.pieces > 1 ? "s" : ""}
                    </span>
                  </p>
                  {r.description ? (
                    <p className="text-muted-foreground pl-12 text-xs">{r.description}</p>
                  ) : null}
                  <details className="border-border ml-12 rounded-lg border p-2">
                    <summary className="cursor-pointer text-xs font-medium">Modifier</summary>
                    <FormulaireRubrique action={enregistrerRubriqueAction} rubrique={r} />
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </section>
  );
}
