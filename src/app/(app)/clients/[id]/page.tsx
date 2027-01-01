import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ApercuFiche } from "@/components/clients/apercu-fiche";
import { ConsentementsFiche } from "@/components/clients/consentements-fiche";
import { ContactsFiche } from "@/components/clients/contacts-fiche";
import { chargerContactsClient, rechercherContacts } from "@/lib/contacts/service";
import { FormulaireActivite } from "@/components/clients/formulaire-activite";
import { DocumentsFiche } from "@/components/documents/documents-fiche";
import { DemandesPieces } from "@/components/echeances/demandes-pieces";
import { AbacusFiche } from "@/components/validation/abacus-fiche";
import { DossierPermanent } from "@/components/dossier/dossier-permanent";
import { EnTeteFiche } from "@/components/clients/en-tete-fiche";
import { HistoriqueFiche } from "@/components/clients/historique-fiche";
import { OngletsFiche } from "@/components/clients/onglets-fiche";
import { DemandesFiche } from "@/components/demandes/demandes-fiche";
import { BandeauProchaineEtape } from "@/components/clients/bandeau-prochaine-etape";
import { prochaineEtape } from "@/lib/clients/prochaine-etape";
import { etatConsentement } from "@/lib/consentements/regles";
import { aCompleter } from "@/lib/mandats/portefeuille";
import { FormulaireTache } from "@/components/taches/formulaire-tache";
import { ListeTaches } from "@/components/taches/liste-taches";
import { FormulaireEvenement } from "@/components/regles/formulaire-evenement";
import { ListeEvenements } from "@/components/regles/liste-evenements";
import { journaliserLecture } from "@/lib/audit";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger, permissionEntite } from "@/lib/authz";
import { chargerFiche, chargerHistorique } from "@/lib/clients/fiche";
import { rechercherClients } from "@/lib/clients/liste";
import { schemaParametresListe } from "@/lib/clients/recherche";
import { schemaOnglet } from "@/lib/clients/schema-fiche";
import { chargerTextesEnVigueur } from "@/lib/consentements/service";
import { chargerConsentementsSansScan, chargerDocumentsClient } from "@/lib/documents/service";
import { chargerDemandesClient, chargerEcheancesClient } from "@/lib/echeances/service";
import { chargerElementsClient } from "@/lib/validation/service";
import { chargerDossierPermanent } from "@/lib/dossier/service";
import { chargerAccesClient, entitesGerablesPour } from "@/lib/acces/service";
import { ListeAcces } from "@/components/acces/liste-acces";
import { ResumeMandat } from "@/components/mandats/resume-mandat";
import { chargerMandatsClient } from "@/lib/mandats/service";
import type { UtilisateurConnecte } from "@/lib/authz";
import { TYPES_EVENEMENT } from "@/lib/regles/evenements";
import { typesSaisissablesPour } from "@/lib/regles/saisie";
import { chargerEvenementsClient } from "@/lib/regles/service";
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
import { signalerEvenementAction } from "./evenements/actions";
import { deposerDocumentAction, supprimerDocumentAction } from "./documents/actions";
import { demanderPieceAction, traiterDemandeAction } from "./pieces/actions";
import { proposerAbacusAction } from "./validation/actions";
import {
  enregistrerAffiliationAction,
  enregistrerDonneesEntrepriseAction,
  enregistrerPieceAction,
  supprimerAffiliationAction,
} from "./dossier/actions";
import { changerStatutTacheAction, creerTacheAction } from "../../taches/actions";
import { enregistrerAccesClientAction, supprimerAccesClientAction } from "./acces/actions";
import {
  creerContactAction,
  definirPrincipalAction,
  lierContactAction,
  modifierContactFicheAction,
  retirerContactAction,
} from "./contacts/actions";

const schemaParams = z.object({ id: z.uuid() });
const schemaRecherche = z.object({
  onglet: schemaOnglet,
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
  ouvert: z.string().optional(),
  contact: z.string().trim().max(100).optional().catch(undefined),
  /** Recherche de l'autre client dans la fenêtre « Lier un client ». */
  lien: z.string().trim().max(120).optional().catch(undefined),
  /** `contact` : ouvre la fenêtre « Nouveau contact » (bandeau « Prochaine étape »). */
  ajouter: z.enum(["contact"]).optional().catch(undefined),
  apercu: z.uuid().optional().catch(undefined),
  type: z.enum(TYPES_EVENEMENT).optional().catch(undefined),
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
  const peutVoirMandats = utilisateur.permissions.includes("mandat.consulter");
  const peutGererActivites =
    utilisateur.permissions.includes("activite.gerer") && client.statut !== "efface";
  const peutGererTaches =
    utilisateur.permissions.includes("tache.gerer") && client.statut !== "efface";
  const peutDeposer =
    utilisateur.permissions.includes("document.ecrire") && client.statut !== "efface";
  const peutSupprimerDocuments =
    utilisateur.permissions.includes("document.supprimer") && client.statut !== "efface";
  const peutGererConsentements =
    utilisateur.permissions.includes("consentement.gerer") && client.statut !== "efface";
  const peutSignaler =
    utilisateur.permissions.includes("evenement.saisir") && client.statut !== "efface";
  const peutDemanderPieces =
    utilisateur.permissions.includes("piece.demander") && client.statut !== "efface";
  const peutValider =
    utilisateur.permissions.includes("validation.traiter") && client.statut !== "efface";
  const peutGererDossier =
    utilisateur.permissions.includes("dossier.gerer") && client.statut !== "efface";

  const peutGererContacts = utilisateur.permissions.includes("contact.gerer");
  const [contacts, mandatsFiduciaires] = await Promise.all([
    chargerContactsClient(db, client.id),
    peutVoirMandats ? chargerMandatsClient(db, client.id, "fiduciaire") : Promise.resolve(null),
  ]);
  const mandatOuvert = mandatsFiduciaires?.ouvert ?? null;
  const etape =
    client.statut === "efface"
      ? null
      : prochaineEtape({
          clientId: client.id,
          type: client.type,
          consentement: etatConsentement(client.consentements, textes, "traitement_donnees"),
          peutGererConsentements,
          mandat: mandatOuvert
            ? { id: mandatOuvert.id, numero: mandatOuvert.numero, manque: aCompleter(mandatOuvert) }
            : null,
          nbContacts: contacts.length,
          peutGererContacts,
        });

  return (
    <section aria-labelledby="titre" className="mx-auto max-w-6xl space-y-6">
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
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm break-words text-emerald-900"
        >
          {recherche.message}
        </p>
      ) : null}
      {recherche.erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm break-words"
        >
          {recherche.erreur}
        </p>
      ) : null}

      <EnTeteFiche
        client={client}
        textes={textes}
        peutModifier={peutModifier}
        peutVoirPipeline={utilisateur.permissions.includes("opportunite.gerer")}
      />
      {client.statut === "efface" ? (
        <p className="text-muted-foreground text-sm">
          Fiche effacée au sens nLPD : seules les données soumises à une obligation de conservation
          subsistent.
        </p>
      ) : (
        <>
          {etape ? <BandeauProchaineEtape etape={etape} /> : null}
          <OngletsFiche clientId={client.id} courant={onglet} entites={utilisateur.entites} />
          {onglet === "apercu" ? (
            <ApercuFiche
              client={client}
              peutModifier={peutModifier}
              entitesUtilisateur={utilisateur.entites}
              rechercheLien={recherche.lien || undefined}
              clientsTrouves={
                recherche.lien && peutModifier
                  ? (
                      await rechercherClients(
                        contexte,
                        schemaParametresListe.parse({ q: recherche.lien }),
                        8,
                      )
                    ).lignes
                  : []
              }
              actions={{
                ajouterLien: ajouterLienAction,
                supprimerLien: supprimerLienAction,
                ajouterIdentifiant: ajouterIdentifiantAction,
                supprimerIdentifiant: supprimerIdentifiantAction,
              }}
            />
          ) : null}
          {onglet === "apercu" ? (
            <ContactsFiche
              clientId={client.id}
              contacts={contacts}
              peutGerer={peutGererContacts}
              recherche={recherche.contact || undefined}
              trouves={
                recherche.contact && peutGererContacts
                  ? await rechercherContacts(db, client.id, recherche.contact)
                  : []
              }
              ouvrirAjout={recherche.ajouter === "contact" && peutGererContacts}
              actions={{
                creer: creerContactAction,
                lier: lierContactAction,
                modifier: modifierContactFicheAction,
                definirPrincipal: definirPrincipalAction,
                retirer: retirerContactAction,
              }}
            />
          ) : null}
          {onglet === "apercu" && peutValider ? <Abacus clientId={client.id} db={db} /> : null}
          {onglet in ENTITES_UI && onglet !== "fiduciaire" ? (
            <VoletEntite code={onglet as EntiteCode} />
          ) : null}
          {onglet === "fiduciaire" && peutVoirMandats ? (
            <ResumeMandat
              clientId={client.id}
              mandats={mandatsFiduciaires!}
              peutCreer={utilisateur.permissions.includes("mandat.creer")}
              affectations={client.affectations.filter((a) => a.entite.code === "fiduciaire")}
            />
          ) : null}
          {onglet === "fiduciaire" ? (
            <Dossier
              clientId={client.id}
              ide={client.ide}
              db={db}
              peutGerer={peutGererDossier}
              peutDemander={peutDemanderPieces}
            />
          ) : null}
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
          {onglet === "demandes" ? (
            <DemandesFiche
              cible={{ clientId: client.id }}
              clientId={client.id}
              retour={`/clients/${client.id}?onglet=demandes`}
              utilisateur={utilisateur}
            />
          ) : null}
          {onglet === "evenements" ? (
            <Evenements
              clientId={client.id}
              db={db}
              entites={utilisateur.entites}
              peutSignaler={peutSignaler}
              type={recherche.type}
            />
          ) : null}
          {onglet === "documents" ? (
            <Documents
              clientId={client.id}
              db={db}
              entites={utilisateur.entites}
              apercu={recherche.apercu}
              peutDeposer={peutDeposer}
              peutSupprimer={peutSupprimerDocuments}
            />
          ) : null}
          {onglet === "pieces" ? (
            <Pieces
              clientId={client.id}
              db={db}
              entites={utilisateur.entites}
              peutDemander={peutDemanderPieces}
            />
          ) : null}
          {onglet === "acces" ? (
            <AccesClient clientId={client.id} db={db} utilisateur={utilisateur} />
          ) : null}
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
        vide={
          peutGerer
            ? "Aucune tâche pour ce client. « Nouvelle tâche » en crée une."
            : "Aucune tâche pour ce client."
        }
      />
    </section>
  );
}

async function Evenements({
  clientId,
  db,
  entites,
  peutSignaler,
  type,
}: {
  clientId: string;
  db: Parameters<typeof chargerEvenementsClient>[0];
  entites: readonly EntiteCode[];
  peutSignaler: boolean;
  type: z.infer<typeof schemaRecherche>["type"];
}) {
  const evenements = await chargerEvenementsClient(db, clientId);
  const types = typesSaisissablesPour(entites);
  return (
    <section aria-labelledby="titre-evenements" className="space-y-4">
      <h2 id="titre-evenements" className="text-lg font-semibold">
        Événements
      </h2>
      <p className="text-muted-foreground text-xs">
        Faits métier qui font travailler une autre entité (entrée d&apos;un salarié, sinistre,
        matériel facturé…). Un événement n&apos;est visible que par son entité source, puis par
        l&apos;entité cible d&apos;une règle qui s&apos;est déclenchée. Rien ne se déclenche sans
        consentement « partage intra-groupe » signé.
      </p>
      {peutSignaler ? (
        <FormulaireEvenement
          action={signalerEvenementAction}
          clientId={clientId}
          types={types}
          type={type && types.includes(type) ? type : undefined}
        />
      ) : null}
      <ListeEvenements evenements={evenements} />
    </section>
  );
}

async function Documents({
  clientId,
  db,
  entites,
  apercu,
  peutDeposer,
  peutSupprimer,
}: {
  clientId: string;
  db: Parameters<typeof chargerDocumentsClient>[0];
  entites: readonly EntiteCode[];
  apercu: string | undefined;
  peutDeposer: boolean;
  peutSupprimer: boolean;
}) {
  const [documents, consentements] = await Promise.all([
    chargerDocumentsClient(db, clientId),
    peutDeposer ? chargerConsentementsSansScan(db, clientId) : Promise.resolve([]),
  ]);
  return (
    <DocumentsFiche
      clientId={clientId}
      documents={documents}
      consentements={consentements}
      entites={entites}
      apercu={apercu}
      peutDeposer={peutDeposer}
      peutSupprimer={peutSupprimer}
      actions={{ deposer: deposerDocumentAction, supprimer: supprimerDocumentAction }}
    />
  );
}

async function Pieces({
  clientId,
  db,
  entites,
  peutDemander,
}: {
  clientId: string;
  db: Parameters<typeof chargerDemandesClient>[0];
  entites: readonly EntiteCode[];
  peutDemander: boolean;
}) {
  const [demandes, documents, echeances] = await Promise.all([
    chargerDemandesClient(db, clientId),
    chargerDocumentsClient(db, clientId),
    chargerEcheancesClient(db, clientId),
  ]);
  return (
    <DemandesPieces
      clientId={clientId}
      demandes={demandes}
      documents={documents}
      echeances={echeances}
      entites={entites}
      peutDemander={peutDemander}
      actions={{ demander: demanderPieceAction, traiter: traiterDemandeAction }}
    />
  );
}

async function Dossier({
  clientId,
  ide,
  db,
  peutGerer,
  peutDemander,
}: {
  clientId: string;
  ide: string | null;
  db: Parameters<typeof chargerDossierPermanent>[0];
  peutGerer: boolean;
  peutDemander: boolean;
}) {
  const [dossier, documents, acces] = await Promise.all([
    chargerDossierPermanent(db, clientId),
    peutGerer ? chargerDocumentsClient(db, clientId) : Promise.resolve([]),
    chargerAccesClient(db, clientId),
  ]);
  const coffres: Record<string, string> = {};
  for (const a of acces) {
    if (a.affiliation && a.urlCoffre) {
      coffres[a.affiliation.id] ??= a.urlCoffre;
    }
  }
  return (
    <DossierPermanent
      clientId={clientId}
      ide={ide}
      dossier={dossier}
      coffres={coffres}
      documents={documents}
      peutGerer={peutGerer}
      peutDemander={peutDemander}
      actions={{
        donnees: enregistrerDonneesEntrepriseAction,
        affiliation: enregistrerAffiliationAction,
        supprimerAffiliation: supprimerAffiliationAction,
        piece: enregistrerPieceAction,
        demanderPiece: demanderPieceAction,
      }}
    />
  );
}

async function AccesClient({
  clientId,
  db,
  utilisateur,
}: {
  clientId: string;
  db: Parameters<typeof chargerAccesClient>[0];
  utilisateur: UtilisateurConnecte;
}) {
  const [acces, gerables, affiliations] = await Promise.all([
    chargerAccesClient(db, clientId),
    entitesGerablesPour(utilisateur, clientId),
    db.affiliationSociale.findMany({
      where: { clientId },
      select: { id: true, type: true, assureur: true },
      orderBy: { type: "asc" },
    }),
  ]);
  return (
    <ListeAcces
      acces={acces}
      clientId={clientId}
      gerables={gerables}
      entitesChoix={utilisateur.entites}
      affiliations={affiliations}
      actions={{ enregistrer: enregistrerAccesClientAction, supprimer: supprimerAccesClientAction }}
    />
  );
}

async function Abacus({
  clientId,
  db,
}: {
  clientId: string;
  db: Parameters<typeof chargerElementsClient>[0];
}) {
  const elements = await chargerElementsClient(db, clientId);
  return <AbacusFiche clientId={clientId} elements={elements} action={proposerAbacusAction} />;
}
