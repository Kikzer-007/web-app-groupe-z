import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Power, PowerOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Confirmation } from "@/components/ui/confirmation";
import { FormulaireParametres } from "@/components/regles/formulaire-parametres";
import { PastilleEtat } from "@/components/regles/tableau-regles";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { Exporter } from "@/components/ui/exporter";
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
  // Impact d'une désactivation (ADM-26) : déclenchements visibles des 30 derniers jours.
  const depuis = new Date();
  depuis.setUTCDate(depuis.getUTCDate() - 30);
  const declenchements30Jours = await db.declenchementRegle.count({
    where: { regleId: regle.id, createdAt: { gte: depuis } },
  });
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
        <div className="min-w-0">
          <h1 id="titre" className="flex flex-wrap items-center gap-2 text-3xl break-words">
            {regle.libelle}
            <PastilleEtat active={regle.active} />
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">{regle.description}</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Événement {LIBELLES_TYPE_EVENEMENT[regle.typeEvenement].toLowerCase()} ·{" "}
            {ENTITES_UI[regle.entiteSource.code].libelle} →{" "}
            {ENTITES_UI[regle.entiteCible.code].libelle} · action{" "}
            {LIBELLES_ACTION_REGLE[regle.action].toLowerCase()}
            {regle.modifieePar
              ? ` · modifiée le ${formaterDateHeure(regle.updatedAt)} par ${regle.modifieePar.prenom} ${regle.modifieePar.nom}`
              : ""}
          </p>
          {/* ADM-21 : le code technique reste accessible, sans encombrer l'en-tête. */}
          <details className="text-muted-foreground mt-1 text-xs">
            <summary className="cursor-pointer">Détails techniques</summary>
            <p className="mt-1">
              Code de la règle : <code>{regle.code}</code>
            </p>
          </details>
        </div>
        {peutGerer ? (
          regle.active ? (
            <Confirmation
              declencheur={{
                libelle: "Désactiver la règle",
                icone: <PowerOff aria-hidden="true" />,
                variante: "outline",
              }}
              titre="Désactiver la règle ?"
              message={
                <>
                  <p>
                    Plus aucune tâche, alerte ou opportunité ne sera créée par « {regle.libelle} »
                    tant qu&apos;elle reste désactivée.
                  </p>
                  <p className="mt-2">
                    {declenchements30Jours === 0
                      ? "Elle ne s'est pas déclenchée ces 30 derniers jours."
                      : `Elle s'est déclenchée ${declenchements30Jours} fois ces 30 derniers jours.`}
                  </p>
                </>
              }
              action={activerRegleAction}
              cache={
                <>
                  <input type="hidden" name="code" value={regle.code} />
                  <input type="hidden" name="active" value="0" />
                </>
              }
              libelleConfirmer="Désactiver la règle"
              libelleEnCours="Désactivation…"
            />
          ) : (
            <form action={activerRegleAction}>
              <input type="hidden" name="code" value={regle.code} />
              <input type="hidden" name="active" value="1" />
              <BoutonEnvoi libelleEnCours="Activation…">
                <Power aria-hidden="true" />
                Activer la règle
              </BoutonEnvoi>
            </form>
          )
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
          <Exporter
            route={`/api/regles/${regle.code}/declenchements`}
            description="Les 5000 derniers déclenchements visibles. L'export est journalisé."
          />
        </div>
        {declenchements.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun déclenchement visible.</p>
        ) : (
          <ol className="divide-border divide-y" aria-label="Déclenchements de la règle">
            {declenchements.map((d) => (
              <li key={d.id} className="py-2 text-sm break-words">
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
