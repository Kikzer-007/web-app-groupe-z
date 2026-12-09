import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormulaireParametres } from "@/components/regles/formulaire-parametres";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { formaterDate, formaterDateHeure } from "@/lib/format";
import {
  LIBELLES_ACTION_REGLE,
  LIBELLES_SOURCE_EVENEMENT,
  LIBELLES_STATUT_DECLENCHEMENT,
  LIBELLES_TYPE_EVENEMENT,
  resumerEvenement,
} from "@/lib/regles/evenements";
import { estCodeRegle } from "@/lib/regles/parametres";
import { chargerRegle } from "@/lib/regles/service";
import { activerRegleAction, modifierParametresAction } from "../actions";

const schemaParams = z.object({ code: z.string().regex(/^[a-z][a-z0-9_]{2,63}$/) });
const schemaRecherche = z.object({
  message: z.string().max(200).optional(),
  erreur: z.string().max(300).optional(),
});

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Règle d'automatisation" };

/** Détail d'une règle : description, activation, seuils, derniers déclenchements, export CSV. */
export default async function PageRegle({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db, utilisateur } = await exiger("regle.lire", `/administration/regles/${lu.data.code}`);
  const recherche = schemaRecherche.safeParse(await searchParams);
  const message = recherche.success ? recherche.data.message : undefined;
  const erreur = recherche.success ? recherche.data.erreur : undefined;
  const charge = await chargerRegle(db, lu.data.code);
  if (!charge) {
    notFound();
  }
  const { regle, declenchements } = charge;
  const peutGerer = utilisateur.permissions.includes("regle.gerer");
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
        <Link href="/administration/regles" className="hover:underline">
          Règles d&apos;automatisation
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{regle.libelle}</span>
      </nav>
      {message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {message}
        </p>
      ) : null}
      {erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {erreur}
        </p>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="titre" className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            {regle.libelle}
            <Badge variant={regle.active ? "default" : "secondary"}>
              {regle.active ? "Active" : "Inactive"}
            </Badge>
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">{regle.description}</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Code <code>{regle.code}</code> · événement{" "}
            {LIBELLES_TYPE_EVENEMENT[regle.typeEvenement]} ·{" "}
            {ENTITES_UI[regle.entiteSource.code].libelle} →{" "}
            {ENTITES_UI[regle.entiteCible.code].libelle} · action{" "}
            {LIBELLES_ACTION_REGLE[regle.action].toLowerCase()}
            {regle.modifieePar
              ? ` · modifiée le ${formaterDateHeure(regle.updatedAt)} par ${regle.modifieePar.prenom} ${regle.modifieePar.nom}`
              : ""}
          </p>
        </div>
        {peutGerer ? (
          <form action={activerRegleAction}>
            <input type="hidden" name="code" value={regle.code} />
            <input type="hidden" name="active" value={regle.active ? "0" : "1"} />
            <Button type="submit" variant={regle.active ? "outline" : "default"}>
              {regle.active ? "Désactiver la règle" : "Activer la règle"}
            </Button>
          </form>
        ) : null}
      </div>

      <section aria-labelledby="titre-parametres" className="space-y-3">
        <h2 id="titre-parametres" className="text-lg font-semibold">
          Paramètres
        </h2>
        {estCodeRegle(regle.code) ? (
          <FormulaireParametres
            action={modifierParametresAction}
            code={regle.code}
            parametres={(regle.parametres ?? {}) as Record<string, unknown>}
            modifiable={peutGerer}
          />
        ) : (
          <p className="text-muted-foreground text-sm">
            Règle inconnue du moteur : ses paramètres ne sont pas modifiables ici.
          </p>
        )}
      </section>

      <section aria-labelledby="titre-declenchements" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="titre-declenchements" className="text-lg font-semibold">
            Derniers déclenchements
          </h2>
          <a
            href={`/api/regles/${regle.code}/declenchements`}
            className="text-sm underline"
            download={`declenchements-${regle.code}.csv`}
          >
            Exporter en CSV
          </a>
        </div>
        {declenchements.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun déclenchement visible.</p>
        ) : (
          <ol className="divide-border divide-y" aria-label="Déclenchements de la règle">
            {declenchements.map((d) => (
              <li key={d.id} className="py-2 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground font-mono text-xs">
                    {formaterDateHeure(d.createdAt)}
                  </span>
                  <Link href={`/clients/${d.client.id}`} className="font-medium underline">
                    {d.client.nom}
                  </Link>
                  <Badge
                    variant={
                      d.statut === "cree"
                        ? "default"
                        : d.statut === "erreur"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {LIBELLES_STATUT_DECLENCHEMENT[d.statut]}
                  </Badge>
                </p>
                <p className="text-muted-foreground text-xs">
                  {resumerEvenement(
                    d.evenement.type,
                    (d.evenement.donnees ?? {}) as Record<string, unknown>,
                  )}{" "}
                  · {formaterDate(d.evenement.survenuLe)} ·{" "}
                  {LIBELLES_SOURCE_EVENEMENT[d.evenement.source]}
                  {d.message ? ` · ${d.message}` : ""}
                  {d.details && typeof d.details === "object" && !Array.isArray(d.details)
                    ? ` · ${Object.entries(d.details)
                        .map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(", ") : String(v)}`)
                        .join(", ")}`
                    : ""}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
