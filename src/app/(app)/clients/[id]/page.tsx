import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ApercuFiche } from "@/components/clients/apercu-fiche";
import { ConsentementsFiche } from "@/components/clients/consentements-fiche";
import { FormulaireActivite } from "@/components/clients/formulaire-activite";
import { EnTeteFiche } from "@/components/clients/en-tete-fiche";
import { HistoriqueFiche } from "@/components/clients/historique-fiche";
import { OngletsFiche } from "@/components/clients/onglets-fiche";
import { FormulaireTache } from "@/components/taches/formulaire-tache";
import { ListeTaches } from "@/components/taches/liste-taches";
import { Badge } from "@/components/ui/badge";
import { journaliserLecture } from "@/lib/audit";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger, permissionEntite } from "@/lib/authz";
import { chargerDocuments, chargerFiche, chargerHistorique } from "@/lib/clients/fiche";
import { LIBELLES_CATEGORIE_DOCUMENT, LIBELLES_SENSIBILITE } from "@/lib/clients/referentiels";
import { schemaOnglet } from "@/lib/clients/schema-fiche";
import { chargerTextesEnVigueur } from "@/lib/consentements/service";
import { formaterDate } from "@/lib/format";
import { chargerCollaborateurs, chargerTachesClient } from "@/lib/taches/service";
import {
  ajouterIdentifiantAction,
  ajouterLienAction,
  supprimerIdentifiantAction,
  supprimerLienAction,
} from "./actions";
import {
  creerConsentementAction,
  refuserConsentementAction,
  revoquerConsentementAction,
  signerConsentementAction,
} from "./consentements/actions";
import { ajouterActiviteAction } from "./activites/actions";
import { changerStatutTacheAction, creerTacheAction } from "../../taches/actions";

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

  const [client, textes] = await Promise.all([
    chargerFiche(db, lu.data.id),
    chargerTextesEnVigueur(db),
  ]);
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
  const peutGererActivites =
    utilisateur.permissions.includes("activite.gerer") && client.statut !== "efface";
  const peutGererTaches =
    utilisateur.permissions.includes("tache.gerer") && client.statut !== "efface";
  const peutGererConsentements =
    utilisateur.permissions.includes("consentement.gerer") && client.statut !== "efface";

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

      <EnTeteFiche client={client} textes={textes} peutModifier={peutModifier} />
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
            <HistoriqueFiche
              historique={await chargerHistorique(db, client.id)}
              formulaireActivite={
                peutGererActivites ? (
                  <FormulaireActivite
                    action={ajouterActiviteAction}
                    clientId={client.id}
                    entites={utilisateur.entites}
                  />
                ) : null
              }
            />
          ) : null}
          {onglet === "taches" ? (
            <TachesClient
              clientId={client.id}
              db={db}
              entites={utilisateur.entites}
              utilisateurId={utilisateur.id}
              peutGerer={peutGererTaches}
            />
          ) : null}
          {onglet === "documents" ? <Documents clientId={client.id} db={db} /> : null}
          {onglet === "consentements" ? (
            <ConsentementsFiche
              client={client}
              textes={textes}
              peutGerer={peutGererConsentements}
              actions={{
                creer: creerConsentementAction,
                signer: signerConsentementAction,
                refuser: refuserConsentementAction,
                revoquer: revoquerConsentementAction,
              }}
            />
          ) : null}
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

async function TachesClient({
  clientId,
  db,
  entites,
  utilisateurId,
  peutGerer,
}: {
  clientId: string;
  db: Parameters<typeof chargerTachesClient>[0];
  entites: readonly EntiteCode[];
  utilisateurId: string;
  peutGerer: boolean;
}) {
  const retour = `/clients/${clientId}?onglet=taches`;
  const [taches, collaborateurs] = await Promise.all([
    chargerTachesClient(db, clientId),
    peutGerer ? chargerCollaborateurs(db) : Promise.resolve([]),
  ]);
  return (
    <section aria-labelledby="titre-taches" className="space-y-4">
      <h2 id="titre-taches" className="text-lg font-semibold">
        Tâches
      </h2>
      <p className="text-muted-foreground text-xs">
        Tâches liées à ce client. Une tâche d&apos;entité n&apos;est visible que par les
        collaborateurs de cette entité ; une tâche groupe par tous.
      </p>
      {peutGerer ? (
        <FormulaireTache
          action={creerTacheAction}
          retour={retour}
          clientId={clientId}
          entites={entites}
          collaborateurs={collaborateurs}
          responsableParDefaut={utilisateurId}
        />
      ) : null}
      <ListeTaches
        taches={taches}
        libelle="Tâches du client"
        retour={retour}
        action={changerStatutTacheAction}
        peutGerer={peutGerer}
        afficherClient={false}
        vide="Aucune tâche pour ce client."
      />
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
