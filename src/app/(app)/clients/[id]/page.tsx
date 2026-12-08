import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ApercuFiche } from "@/components/clients/apercu-fiche";
import { EnTeteFiche } from "@/components/clients/en-tete-fiche";
import { HistoriqueFiche } from "@/components/clients/historique-fiche";
import { OngletsFiche } from "@/components/clients/onglets-fiche";
import { Badge } from "@/components/ui/badge";
import { journaliserLecture } from "@/lib/audit";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger, permissionEntite } from "@/lib/authz";
import { chargerDocuments, chargerFiche, chargerHistorique } from "@/lib/clients/fiche";
import {
  LIBELLES_CATEGORIE_DOCUMENT,
  LIBELLES_SENSIBILITE,
  LIBELLES_STATUT_CONSENTEMENT,
} from "@/lib/clients/referentiels";
import { schemaOnglet } from "@/lib/clients/schema-fiche";
import { formaterDate, formaterDateHeure } from "@/lib/format";
import {
  ajouterIdentifiantAction,
  ajouterLienAction,
  supprimerIdentifiantAction,
  supprimerLienAction,
} from "./actions";

const schemaParams = z.object({ id: z.uuid() });
const schemaRecherche = z.object({
  onglet: schemaOnglet,
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
  ouvert: z.string().optional(),
});

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Fiche client" };

/**
 * Fiche client groupe : en-tête, onglets Aperçu / entités / Historique /
 * Documents / Consentements. Un onglet d'entité exige l'accès à l'entité.
 * Chaque ouverture est journalisée (lecture).
 */
export default async function PageClient({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db, contexte, utilisateur } = await exiger("client.lire", `/clients/${lu.data.id}`);
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const onglet = recherche.onglet;
  if (onglet in ENTITES_UI && !utilisateur.entites.includes(onglet as EntiteCode)) {
    await exiger(permissionEntite(onglet as EntiteCode), `/clients/${lu.data.id}?onglet=${onglet}`);
  }

  const client = await chargerFiche(db, lu.data.id);
  if (!client) {
    notFound();
  }
  await journaliserLecture(contexte, {
    ressource: "client",
    ressourceId: client.id,
    clientId: client.id,
  });
  if (client.statut === "efface" && onglet !== "apercu") {
    redirect(`/clients/${client.id}`);
  }
  const peutModifier =
    utilisateur.permissions.includes("client.ecrire") && client.statut !== "efface";

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/clients" className="hover:underline">
          Clients
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{client.numeroGroupe}</span>
      </nav>
      {recherche.ouvert === "1" ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          Client ouvert sous le numéro {client.numeroGroupe}. Le consentement est à faire signer.
        </p>
      ) : null}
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

      <EnTeteFiche client={client} peutModifier={peutModifier} />
      {client.statut === "efface" ? (
        <p className="text-muted-foreground text-sm">
          Fiche effacée au sens nLPD : seules les données soumises à une obligation de conservation
          subsistent.
        </p>
      ) : (
        <>
          <OngletsFiche clientId={client.id} courant={onglet} entites={utilisateur.entites} />
          {onglet === "apercu" ? (
            <ApercuFiche
              client={client}
              peutModifier={peutModifier}
              entitesUtilisateur={utilisateur.entites}
              actions={{
                ajouterLien: ajouterLienAction,
                supprimerLien: supprimerLienAction,
                ajouterIdentifiant: ajouterIdentifiantAction,
                supprimerIdentifiant: supprimerIdentifiantAction,
              }}
            />
          ) : null}
          {onglet in ENTITES_UI ? <VoletEntite code={onglet as EntiteCode} /> : null}
          {onglet === "historique" ? (
            <HistoriqueFiche historique={await chargerHistorique(db, client.id)} />
          ) : null}
          {onglet === "documents" ? <Documents clientId={client.id} db={db} /> : null}
          {onglet === "consentements" ? <Consentements client={client} /> : null}
        </>
      )}
    </section>
  );
}

function VoletEntite({ code }: { code: EntiteCode }) {
  const ui = ENTITES_UI[code];
  return (
    <section aria-labelledby={`titre-${code}`} className={`border-l-4 pl-4 ${ui.couleurBordure}`}>
      <h2 id={`titre-${code}`} className="text-lg font-semibold">
        {ui.libelle}
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">{ui.description}</p>
      <p className="mt-4 text-sm">Données disponibles en phase 2 (synchronisations Windmill).</p>
    </section>
  );
}

async function Documents({
  clientId,
  db,
}: {
  clientId: string;
  db: Parameters<typeof chargerDocuments>[0];
}) {
  const documents = await chargerDocuments(db, clientId);
  return (
    <section aria-labelledby="titre-documents">
      <h2 id="titre-documents" className="text-lg font-semibold">
        Documents
      </h2>
      <p className="text-muted-foreground mt-1 text-xs">
        Le dépôt, le téléchargement et l&apos;aperçu arrivent à l&apos;étape 7 de la phase 1. Vous
        ne voyez que les documents de vos entités et des sensibilités que vous pouvez lire.
      </p>
      {documents.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-sm">Aucun document visible.</p>
      ) : (
        <ul className="divide-border mt-3 divide-y" aria-label="Documents">
          {documents.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span>
                <span className="font-medium">{d.nom}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {LIBELLES_CATEGORIE_DOCUMENT[d.categorie]} · {formaterDate(d.createdAt)} ·{" "}
                  {d.deposePar.prenom} {d.deposePar.nom}
                  {d.entite ? ` · ${ENTITES_UI[d.entite.code].libelle}` : ""}
                </span>
              </span>
              {d.sensibilite !== "normale" ? (
                <Badge variant="destructive">{LIBELLES_SENSIBILITE[d.sensibilite]}</Badge>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Consentements({
  client,
}: {
  client: NonNullable<Awaited<ReturnType<typeof chargerFiche>>>;
}) {
  return (
    <section aria-labelledby="titre-consentements">
      <h2 id="titre-consentements" className="text-lg font-semibold">
        Consentements
      </h2>
      <p className="text-muted-foreground mt-1 text-xs">
        Impression du PDF, enregistrement de la signature et révocation : étape 5 de la phase 1.
      </p>
      {client.consentements.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-sm">Aucun consentement.</p>
      ) : (
        <ul className="divide-border mt-3 divide-y" aria-label="Consentements">
          {client.consentements.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span>
                <span className="font-medium">{c.texte.titre}</span>
                <span className="text-muted-foreground">
                  {" · "}version {c.texte.version} · créé le {formaterDateHeure(c.createdAt)}
                  {c.signeLe ? ` · signé le ${formaterDate(c.signeLe)}` : ""}
                  {c.revoqueLe ? ` · révoqué le ${formaterDate(c.revoqueLe)}` : ""}
                </span>
              </span>
              <Badge variant={c.statut === "signe" ? "secondary" : "outline"}>
                {LIBELLES_STATUT_CONSENTEMENT[c.statut]}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
